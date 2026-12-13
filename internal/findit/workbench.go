package findit

import (
	"context"
	"database/sql"
)

// FavoriteResult keeps the command receipt independent of the number of stock positions.
type FavoriteResult struct {
	ID        string `json:"id"`
	Version   int64  `json:"version"`
	Favorite  bool   `json:"favorite"`
	UpdatedAt string `json:"updated_at"`
}

// Only this command changes the star on an active item, so an older editor
// cannot overwrite it by omitting the field.
func setFavoriteTx(ctx context.Context, tx *sql.Tx, req CommandRequest) (FavoriteResult, error) {
	if req.Entity != "items" || req.ExpectedVersion <= 0 || validateID(req.ID, "item id", true) != nil {
		return FavoriteResult{}, ErrInvalid
	}
	var input struct {
		Favorite *bool `json:"favorite"`
	}
	if err := decodeData(req.Data, &input); err != nil || input.Favorite == nil {
		return FavoriteResult{}, ErrInvalid
	}
	item, err := getItemWithoutAvailability(ctx, tx, req.ID)
	if err != nil {
		return FavoriteResult{}, err
	}
	if item.Archived || item.Version != req.ExpectedVersion {
		return FavoriteResult{}, ErrConflict
	}
	result := FavoriteResult{ID: item.ID, Version: item.Version, Favorite: item.Favorite, UpdatedAt: item.UpdatedAt}
	if item.Favorite == *input.Favorite {
		return result, nil
	}
	statement := "DELETE FROM item_favorites WHERE item_id=?"
	if *input.Favorite {
		statement = "INSERT INTO item_favorites(item_id) VALUES(?)"
	}
	if _, err := tx.ExecContext(ctx, statement, req.ID); err != nil {
		return FavoriteResult{}, mapWriteError(err, "set item favorite")
	}
	result.Favorite, result.Version, result.UpdatedAt = *input.Favorite, item.Version+1, nowString()
	if _, err := tx.ExecContext(ctx, "UPDATE items SET version=?,updated_at=? WHERE id=?", result.Version, result.UpdatedAt, result.ID); err != nil {
		return FavoriteResult{}, mapWriteError(err, "update favorite version")
	}
	return result, nil
}

// itemMatch keeps printed codes, FTS and case-sensitive engineering values
// consistent across the workbench and the contents of a location.
func itemMatch(query string) (string, []any, error) {
	if prefix, requested, err := queryIDPrefix(query); err != nil {
		return "", nil, err
	} else if requested {
		return "i.id>=? AND i.id<?", []any{prefix, prefix + "\uffff"}, nil
	}
	match := BuildMatch(query)
	if match == "" {
		return "", nil, nil
	}
	const textClause = "i.id IN (SELECT f.item_id FROM findit_items_fts f WHERE findit_items_fts MATCH ?)"
	if clause, args, ok := quantitySearchClause(query); ok {
		// Avoid case-folded SI prefixes and stale property aliases in FTS.
		return "(" + textClause + " OR " + clause + ")", append([]any{"- properties : (" + match + ")"}, args...), nil
	}
	return textClause, []any{match}, nil
}

// LocationContent is one distinct item. Its availability only covers the requested scope.
type LocationContent struct {
	ID            string       `json:"id"`
	Name          string       `json:"name"`
	Manufacturer  string       `json:"manufacturer,omitempty"`
	PartNumber    string       `json:"part_number,omitempty"`
	Category      string       `json:"category"`
	TemplateID    string       `json:"template_id"`
	PackageFamily string       `json:"package_family,omitempty"`
	ImageID       string       `json:"image_id,omitempty"`
	IconID        string       `json:"icon_id,omitempty"`
	Unit          string       `json:"unit"`
	Availability  Availability `json:"availability"`
}

func locationContents(ctx context.Context, db queryer, req QueryRequest) (SearchResult, error) {
	if req.Entity != "locations" || validateID(req.ID, "location id", true) != nil || len(req.Query) > 512 ||
		!oneOf(req.LocationScope, "", "subtree", "direct") || req.LocationID != "" || req.TemplateID != "" ||
		req.Category != "" || req.Package != "" || req.LowStock || req.AvailableOnly || len(req.Filters) > 0 {
		return SearchResult{}, ErrInvalid
	}
	limit, offset, err := pagination(req.Limit, req.Offset)
	if err != nil {
		return SearchResult{}, err
	}
	location, err := getLocation(ctx, db, req.ID)
	if err != nil {
		return SearchResult{}, err
	}
	if location.Archived {
		return SearchResult{}, ErrNotFound
	}
	match, args, err := itemMatch(req.Query)
	if err != nil {
		return SearchResult{}, err
	}
	// UNION bounds traversal even if a damaged database contains a parent cycle.
	const scope = `WITH RECURSIVE places(id) AS (
		SELECT ? UNION SELECT l.id FROM locations l JOIN places p ON l.parent_id=p.id
		WHERE ? AND l.archived=0
	)`
	from := ` FROM places p JOIN stocks s ON s.location_id=p.id JOIN items i ON i.id=s.item_id
		WHERE s.quantity_micro>0 AND i.archived=0`
	if match != "" {
		from += " AND " + match
	}
	args = append([]any{req.ID, req.LocationScope != "direct"}, args...)
	result := SearchResult{Items: []any{}, Limit: limit, Offset: offset}
	if err := db.QueryRowContext(ctx, scope+" SELECT count(DISTINCT i.id)"+from, args...).Scan(&result.Total); err != nil {
		return SearchResult{}, wrapError("unavailable", "count location contents", err)
	}
	if offset >= result.Total {
		return result, nil
	}
	// Limit the item IDs first. Aggregate holds per stock position so multiple
	// reservations never multiply a position's physical quantity.
	rows, err := db.QueryContext(ctx, scope+`, page AS (
		SELECT DISTINCT i.id, i.name`+from+` ORDER BY i.name COLLATE NOCASE,i.id LIMIT ? OFFSET ?
	)
	SELECT i.id,i.name,i.manufacturer,i.part_number,i.category,i.template_id,i.package_family,i.image_id,i.icon_id,i.unit,
		sum(s.quantity_micro),sum(COALESCE((SELECT sum(r.quantity_micro-r.consumed_micro-r.released_micro)
			FROM reservations r WHERE r.stock_id=s.id),0))
	FROM page JOIN items i ON i.id=page.id JOIN stocks s ON s.item_id=i.id JOIN places p ON p.id=s.location_id
	WHERE s.quantity_micro>0 GROUP BY i.id ORDER BY i.name COLLATE NOCASE,i.id`, append(args, limit, offset)...)
	if err != nil {
		return SearchResult{}, wrapError("unavailable", "query location contents", err)
	}
	defer rows.Close()
	for rows.Next() {
		var item LocationContent
		var onHand, held int64
		if err := rows.Scan(&item.ID, &item.Name, &item.Manufacturer, &item.PartNumber, &item.Category, &item.TemplateID, &item.PackageFamily,
			&item.ImageID, &item.IconID, &item.Unit, &onHand, &held); err != nil {
			return SearchResult{}, wrapError("unavailable", "read location content", err)
		}
		item.Availability = Availability{OnHand: FormatQuantity(onHand), Reserved: FormatQuantity(held), Available: FormatQuantity(onHand - held)}
		result.Items = append(result.Items, item)
	}
	if err := rows.Err(); err != nil {
		return SearchResult{}, wrapError("unavailable", "read location contents", err)
	}
	return result, nil
}
