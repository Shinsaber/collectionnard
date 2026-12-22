package handler

import (
	"bufio"
	"bytes"
	"encoding/json"
	"net/http"
	"time"

	"github.com/shinsaber/colec/internal/model"
)

// accountExportDeadline replaces the server-wide write timeout (30 s) for the
// export of an account, written as it is read: a heavy contributor on a slow
// connection would otherwise get it cut short (audit Q-028).
const accountExportDeadline = 3 * time.Minute

// accountStream writes the export of an account (format collectionnard.account)
// into the response as the store gives it out, section by section and row by
// row, indented as json.MarshalIndent would (audit Q-028): the head and the
// account first, then each section in the order of the store.
type accountStream struct {
	w   http.ResponseWriter
	buf *bufio.Writer
	// rows written in the current section; -1 outside a section.
	rows int
	// scratch holds a value while it is indented.
	scratch bytes.Buffer
}

// started tells whether the response has begun: an error can no longer be answered.
func (a *accountStream) started() bool { return a.buf != nil }

func (a *accountStream) Account(account json.RawMessage) error {
	attachment(a.w, "application/json", "collectionnard-account-"+today()+".json")
	a.buf, a.rows = bufio.NewWriter(a.w), -1
	_, _ = a.buf.WriteString("{")
	for i, field := range []struct {
		name  string
		value any
	}{
		{"format", model.AccountFormat}, {"version", model.ExportVersion}, {"exported_at", time.Now().UTC()},
		{"users", account},
	} {
		if i > 0 {
			_ = a.buf.WriteByte(',')
		}
		value, err := json.Marshal(field.value)
		if err != nil {
			return err
		}
		if err := a.field(field.name); err != nil {
			return err
		}
		if err := a.indented(value, "  "); err != nil {
			return err
		}
	}
	return nil
}

func (a *accountStream) Section(name string) error {
	a.endSection()
	_ = a.buf.WriteByte(',')
	if err := a.field(name); err != nil {
		return err
	}
	_, _ = a.buf.WriteString("[")
	a.rows = 0
	return nil
}

func (a *accountStream) Row(row json.RawMessage) error {
	if a.rows > 0 {
		_ = a.buf.WriteByte(',')
	}
	_, _ = a.buf.WriteString("\n    ")
	a.rows++
	if err := a.indented(row, "    "); err != nil {
		return err
	}
	// Ce qui est prêt part au client : le tampon ne grossit pas avec l'export.
	if a.buf.Buffered() > 32<<10 {
		return a.buf.Flush()
	}
	return nil
}

// close ends the last section and the document, and sends what is left.
func (a *accountStream) close() error {
	a.endSection()
	_, _ = a.buf.WriteString("\n}\n")
	return a.buf.Flush()
}

// field writes `\n  "name": `.
func (a *accountStream) field(name string) error {
	key, err := json.Marshal(name)
	if err != nil {
		return err
	}
	_, _ = a.buf.WriteString("\n  ")
	_, _ = a.buf.Write(key)
	_, _ = a.buf.WriteString(": ")
	return nil
}

// endSection closes the list of the current section, if one is open.
func (a *accountStream) endSection() {
	switch {
	case a.rows > 0:
		_, _ = a.buf.WriteString("\n  ]")
	case a.rows == 0:
		_, _ = a.buf.WriteString("]")
	}
	a.rows = -1
}

// indented writes value indented by two spaces under prefix.
func (a *accountStream) indented(value []byte, prefix string) error {
	a.scratch.Reset()
	if err := json.Indent(&a.scratch, value, prefix, "  "); err != nil {
		return err
	}
	_, err := a.buf.Write(a.scratch.Bytes())
	return err
}
