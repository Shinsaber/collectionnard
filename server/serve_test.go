package main

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"testing"
	"time"
)

// A redeploy sends SIGTERM while requests are being served (an import, an
// upload): the process must not leave before they are answered, nor before the
// background tasks have stopped.
// Audit Q-016
func TestRunServer_WaitsForRequestsInFlight(t *testing.T) {
	started, release, shutdownBegan := make(chan struct{}), make(chan struct{}), make(chan struct{})
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		close(started)
		<-release
		_, _ = w.Write([]byte("done"))
	})}
	srv.RegisterOnShutdown(func() { close(shutdownBegan) })
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, stop := context.WithCancel(context.Background())
	taskStopped := make(chan struct{})
	task := func(ctx context.Context) {
		<-ctx.Done()
		close(taskStopped)
	}
	returned := make(chan error, 1)
	go func() { returned <- runServer(ctx, srv, ln, 5*time.Second, task) }()

	answer := make(chan string, 1)
	go func() {
		resp, err := http.Get("http://" + ln.Addr().String())
		if err != nil {
			answer <- "error: " + err.Error()
			return
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		answer <- string(body)
	}()
	<-started

	stop() // the signal
	<-shutdownBegan
	select {
	case err := <-returned:
		t.Fatalf("runServer returned (%v) while a request was still in flight", err)
	case <-time.After(100 * time.Millisecond):
		// Still waiting, as it must: a server that waits can never fail here, whatever the delay.
	}
	close(release)
	if err := <-returned; err != nil {
		t.Fatalf("runServer: %v", err)
	}
	if got := <-answer; got != "done" {
		t.Errorf("the request in flight was cut: %q", got)
	}
	select {
	case <-taskStopped:
	default:
		t.Error("runServer returned before its background task had stopped")
	}
}

// Past the timeout the server stops waiting for a request that never ends, and says so.
func TestRunServer_GivesUpAfterTheTimeout(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	defer close(release)
	srv := &http.Server{Handler: http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		close(started)
		<-release
	})}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, stop := context.WithCancel(context.Background())
	returned := make(chan error, 1)
	go func() { returned <- runServer(ctx, srv, ln, 20*time.Millisecond) }()
	go func() {
		if resp, err := http.Get("http://" + ln.Addr().String()); err == nil {
			_ = resp.Body.Close()
		}
	}()
	<-started
	stop()
	if err := <-returned; !errors.Is(err, context.DeadlineExceeded) {
		t.Errorf("expected the shutdown timeout, got %v", err)
	}
}

// A server that cannot serve reports it instead of waiting for a signal.
func TestRunServer_ReportsAServeFailure(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	_ = ln.Close() // Serve fails at once
	stopped := make(chan struct{})
	err = runServer(context.Background(), &http.Server{}, ln, time.Second, func(ctx context.Context) {
		<-ctx.Done()
		close(stopped)
	})
	if err == nil || errors.Is(err, http.ErrServerClosed) {
		t.Errorf("expected the listener error, got %v", err)
	}
	select {
	case <-stopped:
	default:
		t.Error("the background task must be stopped and waited for")
	}
}
