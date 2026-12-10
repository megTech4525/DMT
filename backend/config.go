package main

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"log"
	"os"
	"path/filepath"
	"strings"
)

type BankDetails struct {
	BankName      string `json:"bank_name"`
	AccountNumber string `json:"account_number"`
	AccountName   string `json:"account_name"`
}

type Config struct {
	Port      string
	DBPath    string // local SQLite file, used when TursoURL is empty
	UploadDir string // only for covers uploaded before images moved into the database

	// Turso (hosted SQLite). When set, books, orders and covers live there,
	// so they survive restarts of a server whose own disk is wiped (e.g. Render's free plan).
	TursoURL   string
	TursoToken string

	// Folder with the built store pages (frontend/out). When set, this server also serves
	// the store, so one program runs everything on a single port.
	StaticDir string

	FrontendURL    string
	BrandName      string
	SeedSampleData bool

	AdminPassword string
	AdminSecret   string

	PaystackSecretKey string
	Bank              BankDetails

	// Number that receives order alerts (international format, digits only, e.g. 234XXXXXXXXXX).
	OwnerWhatsApp string
	// Number customers chat with. Defaults to OwnerWhatsApp.
	StoreWhatsApp string

	WhatsAppProvider    string // "cloud", "callmebot" or "log"
	WACloudToken        string
	WACloudPhoneID      string
	WACloudTemplate     string
	WACloudTemplateLang string
	WACloudAPIVersion   string
	CallMeBotAPIKey     string
}

func env(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func digitsOnly(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// internationalNumber turns the ways people write a Nigerian phone number into the
// international form WhatsApp needs (234 + number without its first 0):
//
//	"0803 123 4567", "08031234567", "+234 803 123 4567", "8031234567" -> "2348031234567"
//
// Numbers already in another country's international form are left as they are.
func internationalNumber(s string) string {
	d := digitsOnly(s)
	switch {
	case len(d) == 11 && d[0] == '0': // local form: 0803...
		return "234" + d[1:]
	case len(d) == 10 && (d[0] == '7' || d[0] == '8' || d[0] == '9'): // local form without the 0
		return "234" + d
	case strings.HasPrefix(d, "2340") && len(d) == 14: // "+234 0803..." (a common slip)
		return "234" + d[4:]
	}
	return d
}

func loadConfig() Config {
	c := Config{
		Port:           env("PORT", "8080"),
		DBPath:         env("DB_PATH", "dmtbookhub.db"),
		UploadDir:      env("UPLOAD_DIR", "uploads"),
		TursoURL:       env("TURSO_DATABASE_URL", ""),
		TursoToken:     env("TURSO_AUTH_TOKEN", ""),
		StaticDir:      env("STATIC_DIR", ""),
		FrontendURL:    strings.TrimRight(env("FRONTEND_URL", ""), "/"),
		BrandName:      env("BRAND_NAME", "DMT BOOK HUB"),
		SeedSampleData: env("SEED_SAMPLE_DATA", "true") == "true",

		AdminPassword: env("ADMIN_PASSWORD", ""),
		AdminSecret:   env("ADMIN_SECRET", ""),

		PaystackSecretKey: env("PAYSTACK_SECRET_KEY", ""),
		Bank: BankDetails{
			BankName:      env("BANK_NAME", ""),
			AccountNumber: env("BANK_ACCOUNT_NUMBER", ""),
			AccountName:   env("BANK_ACCOUNT_NAME", ""),
		},

		OwnerWhatsApp: internationalNumber(env("OWNER_WHATSAPP_NUMBER", "")),
		StoreWhatsApp: internationalNumber(env("STORE_WHATSAPP_NUMBER", "")),

		WhatsAppProvider:    strings.ToLower(env("WHATSAPP_PROVIDER", "log")),
		WACloudToken:        env("WHATSAPP_CLOUD_TOKEN", ""),
		WACloudPhoneID:      env("WHATSAPP_CLOUD_PHONE_NUMBER_ID", ""),
		WACloudTemplate:     env("WHATSAPP_CLOUD_TEMPLATE", ""),
		WACloudTemplateLang: env("WHATSAPP_CLOUD_TEMPLATE_LANG", "en"),
		WACloudAPIVersion:   env("WHATSAPP_CLOUD_API_VERSION", "v23.0"),
		CallMeBotAPIKey:     env("CALLMEBOT_API_KEY", ""),
	}
	// Running locally after "npm run build": serve the built store from ../frontend/out.
	if c.StaticDir == "" {
		if _, err := os.Stat(filepath.Join("..", "frontend", "out", "index.html")); err == nil {
			c.StaticDir = filepath.Join("..", "frontend", "out")
		}
	}
	if c.FrontendURL == "" {
		if c.StaticDir != "" {
			c.FrontendURL = "http://localhost:" + c.Port // store and API on the same address
		} else {
			c.FrontendURL = "http://localhost:3000" // "npm run dev"
		}
	}
	// Hosts such as Render may pass a bare host name ("dmt-web.onrender.com").
	if !strings.Contains(c.FrontendURL, "://") {
		c.FrontendURL = "https://" + c.FrontendURL
	}
	// Render sets RENDER=true. Its free plan wipes the server's disk on every restart.
	if c.TursoURL == "" && os.Getenv("RENDER") != "" {
		log.Println("WARNING: TURSO_DATABASE_URL is not set, so books and orders are saved on this server's own disk. " +
			"Render's free plan wipes that disk on every restart. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.")
	}
	if c.StoreWhatsApp == "" {
		c.StoreWhatsApp = c.OwnerWhatsApp
	}
	if c.AdminSecret == "" {
		buf := make([]byte, 32)
		_, _ = rand.Read(buf)
		c.AdminSecret = hex.EncodeToString(buf)
		log.Println("warning: ADMIN_SECRET not set; using a random one (admins must log in again after each restart)")
	}
	if c.AdminPassword == "" {
		log.Println("warning: ADMIN_PASSWORD not set; admin login is disabled")
	}
	if c.PaystackSecretKey == "" {
		log.Println("warning: PAYSTACK_SECRET_KEY not set; Paystack checkout is disabled (bank transfer still works)")
	}
	return c
}

// loadDotEnv reads KEY=VALUE lines from path into the environment,
// without overriding variables that are already set.
func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, val, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		val = strings.TrimSpace(val)
		val = strings.Trim(val, `"'`)
		if _, exists := os.LookupEnv(key); !exists {
			_ = os.Setenv(key, val)
		}
	}
	if err := sc.Err(); err != nil {
		log.Printf("warning: reading %s: %v", path, err)
	}
}
