package describe

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
)

// Cerebras has no Go SDK. Its API is OpenAI's chat completions, so a single
// request does the job.
const (
	cerebrasURL   = "https://api.cerebras.ai/v1/chat/completions"
	cerebrasModel = "qwen-3.8-27b"
)

type cerebras struct{ apiKey string }

func (cerebras) name() string { return "cerebras" }

type cerebrasPart struct {
	Type     string            `json:"type"`
	Text     string            `json:"text,omitempty"`
	ImageURL *cerebrasImageURL `json:"image_url,omitempty"`
}

type cerebrasImageURL struct {
	URL string `json:"url"`
}

type cerebrasMessage struct {
	Role    string `json:"role"`
	Content any    `json:"content"`
}

type cerebrasRequest struct {
	Model               string            `json:"model"`
	ReasoningEffort     string            `json:"reasoning_effort"`
	Messages            []cerebrasMessage `json:"messages"`
	MaxCompletionTokens int               `json:"max_completion_tokens"`
}

type cerebrasResponse struct {
	Model   string `json:"model"`
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
		FinishReason string `json:"finish_reason"`
	} `json:"choices"`
	Usage struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
}

func (c cerebras) generate(ctx context.Context, image []byte, mediaType string) (generation, error) {
	body, err := json.Marshal(cerebrasRequest{
		Model:           cerebrasModel,
		ReasoningEffort: "none",
		Messages: []cerebrasMessage{
			{Role: "system", Content: instructions},
			{Role: "user", Content: []cerebrasPart{
				{Type: "text", Text: userPrompt},
				{Type: "image_url", ImageURL: &cerebrasImageURL{
					URL: "data:" + mediaType + ";base64," + base64.StdEncoding.EncodeToString(image),
				}},
			}},
		},
		MaxCompletionTokens: maxOutputTokens,
	})
	if err != nil {
		return generation{}, err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, cerebrasURL, bytes.NewReader(body))
	if err != nil {
		return generation{}, err
	}
	request.Header.Set("Authorization", "Bearer "+c.apiKey)
	request.Header.Set("Content-Type", "application/json")
	response, err := httpClient.Do(request)
	if err != nil {
		return generation{}, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode > 299 {
		// Drain a little of the body so the connection can be reused.
		_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 64<<10))
		return generation{}, &statusError{status: response.StatusCode}
	}
	var result cerebrasResponse
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&result); err != nil {
		return generation{}, err
	}
	if len(result.Choices) == 0 {
		return generation{finishReason: "other", modelID: result.Model}, nil
	}
	return generation{
		text:         result.Choices[0].Message.Content,
		finishReason: result.Choices[0].FinishReason,
		modelID:      result.Model,
		inputTokens:  result.Usage.PromptTokens,
		outputTokens: result.Usage.CompletionTokens,
	}, nil
}
