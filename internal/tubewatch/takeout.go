package tubewatch

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
)

const (
	maxTakeoutBytes = 1 << 20
	maxTakeoutRows  = 5000
	importStagger   = 3 * time.Second
	maxImportErrors = 20
)

type takeoutRow struct {
	Row       int
	ChannelID string
	Title     string
}

// parseTakeout ignores header names (Takeout localizes them): the ID column is the one holding UC IDs,
// the title column the remaining non-URL text column. Row numbers count CSV records, header = 1.
func parseTakeout(r io.Reader) ([]takeoutRow, []ImportError, error) {
	data, err := io.ReadAll(io.LimitReader(r, maxTakeoutBytes+1))
	if err != nil {
		return nil, nil, fmt.Errorf("%w: read csv", ErrInvalidInput)
	}
	if len(data) > maxTakeoutBytes {
		return nil, nil, ErrTooLarge
	}
	cr := csv.NewReader(bytes.NewReader(bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))))
	cr.FieldsPerRecord, cr.LazyQuotes = -1, true
	records, err := cr.ReadAll()
	if err != nil {
		return nil, nil, fmt.Errorf("%w: csv: %v", ErrInvalidInput, err)
	}
	if len(records) > maxTakeoutRows+1 {
		return nil, nil, ErrTooLarge
	}
	idCol, titleCol := takeoutColumns(records)
	if idCol < 0 {
		return nil, nil, fmt.Errorf("%w: no channel id column", ErrInvalidInput)
	}
	var rows []takeoutRow
	var errs []ImportError
	for i, rec := range records {
		if strings.TrimSpace(strings.Join(rec, "")) == "" {
			continue
		}
		id := ""
		if idCol < len(rec) {
			id = strings.TrimSpace(rec[idCol])
		}
		if !ValidChannelID(id) {
			if i > 0 {
				errs = append(errs, ImportError{Row: i + 1, Reason: "invalid_channel_id"})
			}
			continue
		}
		title := ""
		if titleCol >= 0 && titleCol < len(rec) {
			title = cleanText(rec[titleCol], 200)
		}
		rows = append(rows, takeoutRow{Row: i + 1, ChannelID: id, Title: title})
	}
	return rows, errs, nil
}

func takeoutColumns(records [][]string) (int, int) {
	width := 0
	for _, rec := range records {
		width = max(width, len(rec))
	}
	ids, texts := make([]int, width), make([]int, width)
	for _, rec := range records {
		for c, v := range rec {
			switch v = strings.TrimSpace(v); {
			case ValidChannelID(v):
				ids[c]++
			case v != "" && !strings.Contains(v, "://"):
				texts[c]++
			}
		}
	}
	idCol, titleCol := -1, -1
	for c := range width {
		if ids[c] > 0 && (idCol < 0 || ids[c] > ids[idCol]) {
			idCol = c
		}
	}
	for c := range width {
		if c != idCol && texts[c] > 0 && (titleCol < 0 || texts[c] > texts[titleCol]) {
			titleCol = c
		}
	}
	return idCol, titleCol
}

func importTakeout(ctx context.Context, st *Store, r io.Reader, now time.Time, capacity int) (ImportResult, error) {
	rows, rowErrs, err := parseTakeout(r)
	if err != nil {
		return ImportResult{}, err
	}
	res := ImportResult{Failed: len(rowErrs), Errors: rowErrs}
	total, err := st.CountChannels(ctx)
	if err != nil {
		return ImportResult{}, err
	}
	seen := map[string]bool{}
	for _, row := range rows {
		if err := ctx.Err(); err != nil {
			return res, err
		}
		if seen[row.ChannelID] {
			res.Duplicates++
			continue
		}
		seen[row.ChannelID] = true
		if total >= capacity {
			exists, err := st.ChannelExists(ctx, row.ChannelID)
			switch {
			case err != nil:
				res.Failed++
				res.Errors = append(res.Errors, ImportError{Row: row.Row, Reason: "store_failed"})
			case exists:
				res.Duplicates++
			default:
				res.Failed++
				res.Errors = append(res.Errors, ImportError{Row: row.Row, Reason: "channel_limit"})
			}
			continue
		}
		title := row.Title
		if title == "" {
			title = row.ChannelID
		}
		ch := Channel{ID: row.ChannelID, Title: title, Mode: ModeList, Status: ChannelPending, NextPollAt: now.Add(time.Duration(res.Added) * importStagger), CreatedAt: now}
		switch err := st.InsertChannel(ctx, ch, ""); {
		case errors.Is(err, ErrDuplicate):
			res.Duplicates++
		case err != nil:
			res.Failed++
			res.Errors = append(res.Errors, ImportError{Row: row.Row, Reason: "store_failed"})
		default:
			res.Added++
			total++
		}
	}
	if len(res.Errors) > maxImportErrors {
		res.Errors = res.Errors[:maxImportErrors]
	}
	return res, nil
}
