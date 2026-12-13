package describe

import (
	"context"
	"errors"

	"google.golang.org/genai"
)

const googleModel = "gemini-3.5-flash-lite"

type google struct{ client *genai.Client }

func newGoogle(apiKey string) (google, error) {
	// No retry options: the SDK then sends a single attempt. v1beta, like the
	// AI SDK, rather than the SDK's default v1.
	client, err := genai.NewClient(context.Background(), &genai.ClientConfig{
		APIKey:      apiKey,
		Backend:     genai.BackendGeminiAPI,
		HTTPClient:  httpClient,
		HTTPOptions: genai.HTTPOptions{APIVersion: "v1beta"},
	})
	return google{client: client}, err
}

func (google) name() string { return "google" }

func (g google) generate(ctx context.Context, image []byte, mediaType string) (generation, error) {
	response, err := g.client.Models.GenerateContent(ctx, googleModel,
		[]*genai.Content{{
			Role: genai.RoleUser,
			Parts: []*genai.Part{
				{Text: userPrompt},
				{InlineData: &genai.Blob{MIMEType: mediaType, Data: image}},
			},
		}},
		&genai.GenerateContentConfig{
			SystemInstruction: &genai.Content{Parts: []*genai.Part{{Text: instructions}}},
			MaxOutputTokens:   maxOutputTokens,
			// This model cannot turn thinking off; minimal is the lowest level.
			ThinkingConfig: &genai.ThinkingConfig{ThinkingLevel: genai.ThinkingLevelMinimal},
		},
	)
	if err != nil {
		return generation{}, err
	}
	result := generation{text: response.Text(), finishReason: "other", modelID: response.ModelVersion}
	if len(response.Candidates) > 0 {
		switch response.Candidates[0].FinishReason {
		case genai.FinishReasonStop:
			result.finishReason = "stop"
		case genai.FinishReasonMaxTokens:
			result.finishReason = "length"
		}
	}
	if usage := response.UsageMetadata; usage != nil {
		result.inputTokens = int(usage.PromptTokenCount)
		result.outputTokens = int(usage.CandidatesTokenCount)
	}
	return result, nil
}

func googleStatus(err error) int {
	var apiErr genai.APIError
	if errors.As(err, &apiErr) {
		return apiErr.Code
	}
	return 0
}
