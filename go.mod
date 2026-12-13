module github.com/Ret2Hell/geotagged-photos

go 1.25.0

require (
	github.com/golang-jwt/jwt/v5 v5.4.0
	github.com/jackc/pgx/v5 v5.13.0
	golang.org/x/sync v0.22.0
)

require (
	github.com/jackc/pgpassfile v1.0.0 // indirect
	github.com/jackc/pgservicefile v0.0.0-20240606120523-5a60cdf6a761 // indirect
	github.com/jackc/puddle/v2 v2.2.3 // indirect
	golang.org/x/text v0.41.0 // indirect
	nextjs.org/go v0.0.0
)

replace nextjs.org/go => ./node_modules/.pnpm/next@16.5.1_@babel+core@7.29.13_@types+node@26.6.6_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/next/go
