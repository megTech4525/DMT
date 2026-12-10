package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Notifier sends a WhatsApp message to the store owner.
type Notifier interface {
	Send(ctx context.Context, message string) error
	Name() string
}

func newNotifier(cfg Config, client *http.Client) Notifier {
	switch cfg.WhatsAppProvider {
	case "cloud":
		if cfg.WACloudToken == "" || cfg.WACloudPhoneID == "" || cfg.OwnerWhatsApp == "" {
			log.Println("warning: WHATSAPP_PROVIDER=cloud but WHATSAPP_CLOUD_TOKEN, WHATSAPP_CLOUD_PHONE_NUMBER_ID or OWNER_WHATSAPP_NUMBER is missing; logging alerts instead")
			return logNotifier{}
		}
		return &cloudNotifier{cfg: cfg, client: client}
	case "callmebot":
		if cfg.CallMeBotAPIKey == "" || cfg.OwnerWhatsApp == "" {
			log.Println("warning: WHATSAPP_PROVIDER=callmebot but CALLMEBOT_API_KEY or OWNER_WHATSAPP_NUMBER is missing; logging alerts instead")
			return logNotifier{}
		}
		return &callMeBotNotifier{cfg: cfg, client: client}
	default:
		return logNotifier{}
	}
}

// logNotifier prints alerts to the server log (useful in development).
type logNotifier struct{}

func (logNotifier) Name() string { return "log" }
func (logNotifier) Send(_ context.Context, msg string) error {
	log.Printf("[whatsapp alert]\n%s", msg)
	return nil
}

// cloudNotifier uses Meta's official WhatsApp Business Cloud API.
// Messages a business starts must use an approved template, so set
// WHATSAPP_CLOUD_TEMPLATE to a template whose body has one variable: {{1}}.
type cloudNotifier struct {
	cfg    Config
	client *http.Client
}

func (n *cloudNotifier) Name() string { return "whatsapp-cloud" }

func (n *cloudNotifier) Send(ctx context.Context, msg string) error {
	payload := map[string]any{
		"messaging_product": "whatsapp",
		"to":                n.cfg.OwnerWhatsApp,
	}
	if n.cfg.WACloudTemplate != "" {
		payload["type"] = "template"
		payload["template"] = map[string]any{
			"name":     n.cfg.WACloudTemplate,
			"language": map[string]string{"code": n.cfg.WACloudTemplateLang},
			"components": []any{map[string]any{
				"type":       "body",
				"parameters": []any{map[string]string{"type": "text", "text": flattenForTemplate(msg)}},
			}},
		}
	} else {
		// Free-form text only reaches the owner within 24h of them messaging the business number.
		payload["type"] = "text"
		payload["text"] = map[string]any{"body": msg, "preview_url": false}
	}
	body, _ := json.Marshal(payload)
	endpoint := fmt.Sprintf("https://graph.facebook.com/%s/%s/messages", n.cfg.WACloudAPIVersion, n.cfg.WACloudPhoneID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+n.cfg.WACloudToken)
	req.Header.Set("Content-Type", "application/json")
	return doAndCheck(n.client, req)
}

// Template variables may not contain newlines, tabs or long runs of spaces.
func flattenForTemplate(msg string) string {
	lines := strings.Split(msg, "\n")
	parts := make([]string, 0, len(lines))
	for _, l := range lines {
		if l = strings.Join(strings.Fields(l), " "); l != "" {
			parts = append(parts, l)
		}
	}
	s := strings.Join(parts, " | ")
	if r := []rune(s); len(r) > 1000 {
		s = string(r[:997]) + "..."
	}
	return s
}

// callMeBotNotifier uses the free CallMeBot service: quick to set up,
// but it can only message the number that registered the API key.
type callMeBotNotifier struct {
	cfg    Config
	client *http.Client
}

func (n *callMeBotNotifier) Name() string { return "callmebot" }

func (n *callMeBotNotifier) Send(ctx context.Context, msg string) error {
	q := url.Values{}
	q.Set("phone", "+"+n.cfg.OwnerWhatsApp)
	q.Set("text", msg)
	q.Set("apikey", n.cfg.CallMeBotAPIKey)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.callmebot.com/whatsapp.php?"+q.Encode(), nil)
	if err != nil {
		return err
	}
	return doAndCheck(n.client, req)
}

func doAndCheck(client *http.Client, req *http.Request) error {
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
		return fmt.Errorf("%s returned %d: %s", req.URL.Host, res.StatusCode, b)
	}
	return nil
}

func methodLabel(m string) string {
	switch m {
	case "paystack":
		return "Paystack"
	case "whatsapp":
		return "Arranged on WhatsApp"
	}
	return "Bank transfer"
}

func (a *App) orderMessage(o Order, headline string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s - %s\n", headline, a.cfg.BrandName)
	fmt.Fprintf(&b, "Ref: %s\n", o.Reference)
	fmt.Fprintf(&b, "Payment: %s\n", methodLabel(o.PaymentMethod))
	if o.TransferSender != "" {
		fmt.Fprintf(&b, "Paid from: %s\n", o.TransferSender)
	}
	fmt.Fprintf(&b, "Customer: %s\nPhone: %s\nEmail: %s\nAddress: %s\n", o.CustomerName, o.CustomerPhone, o.CustomerEmail, o.DeliveryAddress)
	if o.Note != "" {
		fmt.Fprintf(&b, "Note: %s\n", o.Note)
	}
	b.WriteString("Items:\n")
	for _, it := range o.Items {
		fmt.Fprintf(&b, "- %d x %s (%s)\n", it.Quantity, it.Title, formatNaira(it.Price*int64(it.Quantity)))
	}
	fmt.Fprintf(&b, "Total: %s\n", formatNaira(o.Total))
	fmt.Fprintf(&b, "Manage: %s/admin/", a.cfg.FrontendURL)
	return b.String()
}

// notifyOwner sends an order alert in the background so the customer never waits on WhatsApp.
func (a *App) notifyOwner(ref, headline string) {
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		o, err := a.getOrderByRef(ctx, ref)
		if err != nil {
			log.Printf("whatsapp: load order %s: %v", ref, err)
			return
		}
		if err := a.notifier.Send(ctx, a.orderMessage(o, headline)); err != nil {
			log.Printf("whatsapp (%s): order %s: %v", a.notifier.Name(), ref, err)
			return
		}
		log.Printf("whatsapp (%s): owner notified of order %s", a.notifier.Name(), ref)
	}()
}
