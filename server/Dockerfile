FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN go test ./... && CGO_ENABLED=0 go build -o /brain .

FROM alpine:3.22
COPY --from=build /brain /brain
CMD ["/brain"]
