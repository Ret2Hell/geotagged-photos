package storage

import (
	"sync"

	"github.com/Ret2Hell/geotagged-photos/internal/env"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

type Client struct {
	S3      *s3.Client
	Presign *s3.PresignClient
	Bucket  string
}

var Get = sync.OnceValues(func() (*Client, error) {
	config, err := env.LoadStorage()
	if err != nil {
		return nil, err
	}
	client := s3.New(s3.Options{
		BaseEndpoint: aws.String(config.Endpoint),
		Region:       config.Region,
		Credentials: aws.NewCredentialsCache(credentials.NewStaticCredentialsProvider(
			config.AccessKeyID, config.SecretAccessKey, "",
		)),
		UsePathStyle:               true,
		RetryMaxAttempts:           2,
		RequestChecksumCalculation: aws.RequestChecksumCalculationWhenRequired,
		ResponseChecksumValidation: aws.ResponseChecksumValidationWhenRequired,
	})
	return &Client{S3: client, Presign: s3.NewPresignClient(client), Bucket: config.Bucket}, nil
})
