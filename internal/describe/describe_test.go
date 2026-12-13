package describe

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

type captured struct {
	url    string
	header http.Header
	body   map[string]any
}

// fakeTransport answers each request with the next response, recording it.
type fakeTransport struct {
	t         *testing.T
	responses []fakeResponse
	requests  []captured
}

type fakeResponse struct {
	status int
	body   string
}

func (f *fakeTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	raw, _ := io.ReadAll(r.Body)
	var body map[string]any
	if err := json.Unmarshal(raw, &body); err != nil {
		f.t.Fatalf("request body is not JSON: %v", err)
	}
	f.requests = append(f.requests, captured{url: r.URL.String(), header: r.Header, body: body})
	if len(f.responses) == 0 {
		f.t.Fatalf("unexpected request to %s", r.URL)
	}
	next := f.responses[0]
	f.responses = f.responses[1:]
	return &http.Response{
		StatusCode: next.status,
		Header:     http.Header{"Content-Type": {"application/json"}},
		Body:       io.NopCloser(strings.NewReader(next.body)),
		Request:    r,
	}, nil
}

func useTransport(t *testing.T, responses ...fakeResponse) *fakeTransport {
	transport := &fakeTransport{t: t, responses: responses}
	previous := httpClient.Transport
	httpClient.Transport = transport
	t.Cleanup(func() { httpClient.Transport = previous })
	return transport
}

const (
	cerebrasOK      = `{"model":"qwen-3.8-27b","choices":[{"message":{"content":"  A red tram.\n"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":5}}`
	cerebrasTooLong = `{"model":"qwen-3.8-27b","choices":[{"message":{"content":"A red"},"finish_reason":"length"}]}`
	googleOK        = `{"candidates":[{"content":{"role":"model","parts":[{"text":"A blue lake."}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":7,"candidatesTokenCount":4},"modelVersion":"gemini-3.5-flash-lite"}`
)

var jpeg = []byte{0xff, 0xd8, 0xff, 0xe0, 1, 2, 3}

func testModels(t *testing.T) []model {
	g, err := newGoogle("google-key")
	if err != nil {
		t.Fatal(err)
	}
	return []model{cerebras{apiKey: "cerebras-key"}, g}
}

func jsonOf(t *testing.T, v any) string {
	out, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(out)
}

func TestCerebrasRequestMatchesAISDK(t *testing.T) {
	transport := useTransport(t, fakeResponse{200, cerebrasOK})
	got, err := firstUsable(context.Background(), testModels(t), jpeg, "image/jpeg")
	if err != nil || got != "A red tram." {
		t.Fatalf("got %q, %v", got, err)
	}
	request := transport.requests[0]
	if request.url != "https://api.cerebras.ai/v1/chat/completions" {
		t.Errorf("url = %s", request.url)
	}
	if auth := request.header.Get("Authorization"); auth != "Bearer cerebras-key" {
		t.Errorf("authorization = %q", auth)
	}
	// The body the AI SDK sent, captured from @ai-sdk/cerebras.
	want := `{"max_completion_tokens":512,"messages":[{"content":"` + instructions + `","role":"system"},{"content":[{"text":"Describe this photograph.","type":"text"},{"image_url":{"url":"data:image/jpeg;base64,/9j/4AECAw=="},"type":"image_url"}],"role":"user"}],"model":"qwen-3.8-27b","reasoning_effort":"none"}`
	if got := jsonOf(t, request.body); got != want {
		t.Errorf("body\n got %s\nwant %s", got, want)
	}
}

func TestGoogleRequestMatchesAISDK(t *testing.T) {
	transport := useTransport(t, fakeResponse{200, googleOK})
	g := testModels(t)[1]
	got, err := firstUsable(context.Background(), []model{g}, jpeg, "image/jpeg")
	if err != nil || got != "A blue lake." {
		t.Fatalf("got %q, %v", got, err)
	}
	request := transport.requests[0]
	if !strings.HasPrefix(request.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent") {
		t.Errorf("url = %s", request.url)
	}
	if key := request.header.Get("X-Goog-Api-Key"); key != "google-key" {
		t.Errorf("api key header = %q", key)
	}
	// The body the AI SDK sent, captured from @ai-sdk/google, except that the
	// Go SDK also gives the system instruction the user role.
	want := `{"contents":[{"parts":[{"text":"Describe this photograph."},{"inlineData":{"data":"/9j/4AECAw==","mimeType":"image/jpeg"}}],"role":"user"}],"generationConfig":{"maxOutputTokens":512,"thinkingConfig":{"thinkingLevel":"MINIMAL"}},"systemInstruction":{"parts":[{"text":"` + instructions + `"}],"role":"user"}}`
	if got := jsonOf(t, request.body); got != want {
		t.Errorf("body\n got %s\nwant %s", got, want)
	}
}

func TestFallsBackToTheNextModel(t *testing.T) {
	for name, first := range map[string]fakeResponse{
		"server error":         {500, `{"error":{"message":"down"}}`},
		"rejected key":         {401, `{"error":{"message":"bad key"}}`},
		"unusable description": {200, cerebrasTooLong},
	} {
		t.Run(name, func(t *testing.T) {
			transport := useTransport(t, first, fakeResponse{200, googleOK})
			got, err := firstUsable(context.Background(), testModels(t), jpeg, "image/jpeg")
			if err != nil || got != "A blue lake." {
				t.Fatalf("got %q, %v", got, err)
			}
			if len(transport.requests) != 2 {
				t.Fatalf("%d requests, want 2", len(transport.requests))
			}
		})
	}
}

func TestLastModelFailureIsReturned(t *testing.T) {
	useTransport(t, fakeResponse{500, `{}`}, fakeResponse{429, `{"error":{"code":429,"message":"slow down"}}`})
	_, err := firstUsable(context.Background(), testModels(t), jpeg, "image/jpeg")
	if err == nil {
		t.Fatal("want an error")
	}
	if status := Status(err); status != 429 {
		t.Errorf("Status = %d, want 429", status)
	}
}

func TestRejectsUnusableDescriptions(t *testing.T) {
	long := strings.Repeat("😀", 1001) // 2002 UTF-16 code units
	for name, content := range map[string]string{
		"empty":    `"   "`,
		"too long": `"` + long + `"`,
	} {
		t.Run(name, func(t *testing.T) {
			useTransport(t, fakeResponse{200, `{"choices":[{"message":{"content":` + content + `},"finish_reason":"stop"}]}`})
			if _, err := firstUsable(context.Background(), []model{cerebras{apiKey: "k"}}, jpeg, "image/jpeg"); err == nil {
				t.Fatal("want an error")
			}
		})
	}
}
