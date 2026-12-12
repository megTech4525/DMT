package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
)

const paystackBase = "https://api.paystack.co"

type paystackResponse[T any] struct {
	Status  bool   `json:"status"`
	Message string `json:"message"`
	Data    T      `json:"data"`
}

func (a *App) paystackCall(ctx context.Context, method, path string, body any, out any) error {
	var r io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, paystackBase+path, r)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+a.cfg.PaystackSecretKey)
	req.Header.Set("Content-Type", "application/json")
	res, err := a.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		return fmt.Errorf("paystack %s %s: %d %s", method, path, res.StatusCode, raw)
	}
	return json.Unmarshal(raw, out)
}

// paystackInitialize starts a payment and returns the hosted checkout URL.
func (a *App) paystackInitialize(ctx context.Context, o Order) (string, error) {
	var resp paystackResponse[struct {
		AuthorizationURL string `json:"authorization_url"`
	}]
	err := a.paystackCall(ctx, http.MethodPost, "/transaction/initialize", map[string]any{
		"email":        o.CustomerEmail,
		"amount":       o.Total, // kobo
		"currency":     "NGN",
		"reference":    o.Reference,
		"callback_url": a.cfg.FrontendURL + "/order/?ref=" + o.Reference,
		"metadata": map[string]any{
			"customer_name":  o.CustomerName,
			"customer_phone": o.CustomerPhone,
		},
	}, &resp)
	if err != nil {
		return "", err
	}
	if !resp.Status || resp.Data.AuthorizationURL == "" {
		return "", errors.New("paystack initialize: " + resp.Message)
	}
	return resp.Data.AuthorizationURL, nil
}

type paystackTxn struct {
	Status    string `json:"status"`
	Reference string `json:"reference"`
	Amount    int64  `json:"amount"`
	Currency  string `json:"currency"`
}

// confirmPaystack checks a transaction with Paystack and, if it is a full
// successful payment for the order, marks the order paid and alerts the owner.
func (a *App) confirmPaystack(ctx context.Context, o Order, txn paystackTxn) error {
	if txn.Status != "success" {
		return nil
	}
	if txn.Amount != o.Total || txn.Currency != "NGN" {
		log.Printf("paystack: order %s amount mismatch: paid %d %s, expected %d NGN", o.Reference, txn.Amount, txn.Currency, o.Total)
		return nil
	}
	changed, err := a.markPaid(ctx, o.Reference)
	if err != nil {
		return err
	}
	if changed {
		a.notifyOwner(o.Reference, "NEW PAID ORDER")
		a.logHistory(ctx, actorSystem, "order", "status", o.Reference,
			fmt.Sprintf("Order %s paid with Paystack (%s)", o.Reference, formatNaira(o.Total)),
			[]Change{{"Status", statusWord(o.Status), statusWord(StatusPaid)}})
	}
	return nil
}

// POST /api/orders/{ref}/verify — called by the order page after Paystack redirects back.
func (a *App) handlePaystackVerify(w http.ResponseWriter, r *http.Request) {
	o, err := a.getOrderByRef(r.Context(), r.PathValue("ref"))
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "Order not found")
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	if o.PaymentMethod == "paystack" && o.Status == StatusPendingPayment && a.cfg.PaystackSecretKey != "" {
		var resp paystackResponse[paystackTxn]
		err := a.paystackCall(r.Context(), http.MethodGet, "/transaction/verify/"+url.PathEscape(o.Reference), nil, &resp)
		if err != nil {
			log.Printf("paystack verify %s: %v", o.Reference, err)
		} else if err := a.confirmPaystack(r.Context(), o, resp.Data); err != nil {
			serverError(w, err)
			return
		}
		if o, err = a.getOrderByRef(r.Context(), o.Reference); err != nil {
			serverError(w, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, o)
}

// POST /api/paystack/webhook — Paystack calls this on every successful charge,
// so orders are confirmed even if the buyer closes the browser before returning.
func (a *App) handlePaystackWebhook(w http.ResponseWriter, r *http.Request) {
	if a.cfg.PaystackSecretKey == "" {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	mac := hmac.New(sha512.New, []byte(a.cfg.PaystackSecretKey))
	mac.Write(body)
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(expected), []byte(r.Header.Get("X-Paystack-Signature"))) {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	var evt struct {
		Event string      `json:"event"`
		Data  paystackTxn `json:"data"`
	}
	if err := json.Unmarshal(body, &evt); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if evt.Event == "charge.success" {
		o, err := a.getOrderByRef(r.Context(), evt.Data.Reference)
		if err == nil {
			if err := a.confirmPaystack(r.Context(), o, evt.Data); err != nil {
				log.Printf("paystack webhook %s: %v", evt.Data.Reference, err)
				w.WriteHeader(http.StatusInternalServerError) // Paystack will retry
				return
			}
		} else if !errors.Is(err, errNotFound) {
			log.Printf("paystack webhook %s: %v", evt.Data.Reference, err)
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
	}
	w.WriteHeader(http.StatusOK)
}
