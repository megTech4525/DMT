package main

import "testing"

// Run with: go test ./...
func TestInternationalNumber(t *testing.T) {
	cases := map[string]string{
		"08031234567":        "2348031234567", // local form
		"0803 123 4567":      "2348031234567", // with spaces
		"0803-123-4567":      "2348031234567", // with dashes
		"8031234567":         "2348031234567", // local form without the 0
		"2348031234567":      "2348031234567", // already international
		"+234 803 123 4567":  "2348031234567", // with + and spaces
		"+234 0803 123 4567": "2348031234567", // + and the 0 kept by mistake
		"09012345678":        "2349012345678",
		"447911123456":       "447911123456", // another country: unchanged
		"":                   "",
	}
	for in, want := range cases {
		if got := internationalNumber(in); got != want {
			t.Errorf("internationalNumber(%q) = %q, want %q", in, got, want)
		}
	}
}
