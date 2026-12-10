package host

// The modes of wb_io.open (P4b-30).
const (
	FileInput  = 1
	FileOutput = 2
	FileAppend = 3
)

// storeZone is the PRINT # comma zone width, as on the console (section 6.5).
const storeZone = 14

// openFile is one OPEN slot (P4b-30). A reader shares the committed content:
// nobody can change it while the file is open (OUTPUT, APPEND and KILL give
// 55). A writer owns text, which becomes the content on CLOSE. base is the
// committed size of the name at OPEN (name plus content units, 0 for a new
// file) and pend the units the writer adds over base, which count toward the
// quota before the commit (CR-J4).
type openFile struct {
	name string
	mode int32
	text []uint16
	pos  int
	base int
	pend int
}

// storeState is a program's store (P4b-29) and its open-file table. data is
// keyed by unitKey, so a key keeps every UTF-16 unit as a JS Map key does;
// stored counts the committed units and pending the pend of every open
// writer. An operation that grows stored+pending past StoreMaxUnits fails
// with 61 and changes nothing. storage.js mirrors every operation here.
type storeState struct {
	data    map[string][]uint16
	files   map[string][]uint16
	stored  int
	pending int
	open    [StoreFiles + 1]*openFile
}

// loadStore copies src (nil: empty). Entries that break the rules of Check are
// dropped and the quota is not checked (CR-J9; JS: createStore).
func loadStore(src *Store) storeState {
	st := storeState{data: map[string][]uint16{}, files: map[string][]uint16{}}
	if src == nil {
		return st
	}
	for k, v := range src.Data {
		if !validDataKey(k) {
			continue
		}
		ku, vu := UTF16(k), UTF16(v)
		st.data[unitKey(ku)] = vu
		st.stored += len(ku) + len(vu)
	}
	for name, c := range src.Files {
		if n, ok := StoreFileName(UTF16(name)); !ok || n != name {
			continue
		}
		cu := UTF16(c)
		st.files[name] = cu
		st.stored += len(name) + len(cu)
	}
	return st
}

// unitKey turns UTF-16 units into a map key, two bytes per unit.
func unitKey(u []uint16) string {
	b := make([]byte, 2*len(u))
	for i, c := range u {
		b[2*i], b[2*i+1] = byte(c), byte(c>>8)
	}
	return string(b)
}

// keyUnits is the inverse of unitKey.
func keyUnits(k string) []uint16 {
	u := make([]uint16, len(k)/2)
	for i := range u {
		u[i] = uint16(k[2*i]) | uint16(k[2*i+1])<<8
	}
	return u
}

// over reports whether growing the store by delta units passes the quota.
// Only growth can fail, so CLOSE, KILL and DeleteData never do.
func (st *storeState) over(delta int) bool {
	return delta > 0 && st.stored+st.pending+delta > StoreMaxUnits
}

// using reports whether a slot has the file name open; writers limits the
// check to OUTPUT and APPEND slots.
func (st *storeState) using(name string, writers bool) bool {
	for _, f := range st.open {
		if f != nil && f.name == name && (!writers || f.mode != FileInput) {
			return true
		}
	}
	return false
}

// slot returns the file open as num, or 52 for a number outside 1..255 or not
// open; dir 'r' or 'w' adds 54 for the wrong direction.
func (st *storeState) slot(num int32, dir byte) (*openFile, int32) {
	if num < 1 || num > StoreFiles || st.open[num] == nil {
		return nil, 52
	}
	f := st.open[num]
	if (dir == 'r' && f.mode != FileInput) || (dir == 'w' && f.mode == FileInput) {
		return nil, 54
	}
	return f, 0
}

// add appends text to the writer f, or returns 61 when that passes the quota.
func (st *storeState) add(f *openFile, text []uint16) int32 {
	p := max(0, len(f.name)+len(f.text)+len(text)-f.base)
	if st.over(p - f.pend) {
		return 61
	}
	f.text = append(f.text, text...)
	st.pending += p - f.pend
	f.pend = p
	return 0
}

// close empties slot i; a writer's text becomes the file's content (P4b-30).
func (st *storeState) close(i int) {
	f := st.open[i]
	if f == nil {
		return
	}
	st.open[i] = nil
	if f.mode == FileInput {
		return
	}
	st.pending -= f.pend
	st.stored += len(f.name) + len(f.text) - f.base
	st.files[f.name] = f.text
}

// FileOpen is wb_io.open, OPEN name FOR mode AS num (P4b-30). It returns 0 or
// the error number, checked in this order: 5 mode not 1..3; 52 num outside
// 1..255; 55 num in use; 64 bad name; for INPUT 55 when a writer has the file
// open and 53 when it is missing; for OUTPUT and APPEND 55 when any slot has
// it open and 61 past the quota. APPEND starts from the content (or a new
// empty file), OUTPUT from nothing; the content changes on CLOSE.
func (m *Machine) FileOpen(name []uint16, mode, num int32) int32 {
	st := &m.store
	if mode < FileInput || mode > FileAppend {
		return 5
	}
	if num < 1 || num > StoreFiles {
		return 52
	}
	if st.open[num] != nil {
		return 55
	}
	n, ok := StoreFileName(name)
	if !ok {
		return 64
	}
	content, exists := st.files[n]
	if mode == FileInput {
		if st.using(n, true) {
			return 55
		}
		if !exists {
			return 53
		}
		st.open[num] = &openFile{name: n, mode: mode, text: content}
		return 0
	}
	if st.using(n, false) {
		return 55
	}
	f := &openFile{name: n, mode: mode}
	if exists {
		f.base = len(n) + len(content)
		if mode == FileAppend {
			f.text = append([]uint16(nil), content...)
		}
	}
	f.pend = max(0, len(n)+len(f.text)-f.base)
	if st.over(f.pend) {
		return 61
	}
	st.pending += f.pend
	st.open[num] = f
	return 0
}

// FileClose is wb_io.close: num 0 closes every slot in number order, any other
// number its slot; a number outside 1..255 or not open is ignored. Closing a
// writer commits its text and never grows the store.
func (m *Machine) FileClose(num int32) {
	if num == 0 {
		for i := 1; i <= StoreFiles; i++ {
			m.store.close(i)
		}
		return
	}
	if num >= 1 && num <= StoreFiles {
		m.store.close(int(num))
	}
}

// FileWrite is wb_io.write: it appends text to an OUTPUT or APPEND file; 52
// not open, 54 an INPUT file, 61 past the quota.
func (m *Machine) FileWrite(num int32, text []uint16) int32 {
	f, rc := m.store.slot(num, 'w')
	if rc != 0 {
		return rc
	}
	return m.store.add(f, text)
}

// FileZone is wb_io.zone, the comma of PRINT #: 14 - col%14 spaces, where col
// counts the units after the last LF; errors as FileWrite.
func (m *Machine) FileZone(num int32) int32 {
	f, rc := m.store.slot(num, 'w')
	if rc != 0 {
		return rc
	}
	col := 0
	for i := len(f.text) - 1; i >= 0 && f.text[i] != '\n'; i-- {
		col++
	}
	pad := make([]uint16, storeZone-col%storeZone)
	for i := range pad {
		pad[i] = ' '
	}
	return m.store.add(f, pad)
}

// FileReadLine is wb_io.read_line (LINE INPUT #): the text up to the next LF
// without a CR right before it; the LF is consumed. 52 not open, 54 not an
// INPUT file, 62 at the end.
func (m *Machine) FileReadLine(num int32) ([]uint16, int32) {
	f, rc := m.store.slot(num, 'r')
	if rc != 0 {
		return nil, rc
	}
	if f.pos >= len(f.text) {
		return nil, 62
	}
	line, next := scanLine(f.text, f.pos)
	f.pos = next
	return append([]uint16(nil), line...), 0
}

// FileReadItem is wb_io.read_item (INPUT #, one variable): the next item as
// scanItem reads it; errors as FileReadLine.
func (m *Machine) FileReadItem(num int32, numeric bool) ([]uint16, int32) {
	f, rc := m.store.slot(num, 'r')
	if rc != 0 {
		return nil, rc
	}
	item, next, ok := scanItem(f.text, f.pos, numeric)
	if !ok {
		return nil, 62
	}
	f.pos = next
	return append([]uint16(nil), item...), 0
}

// FileEOF is wb_io.eof: -1 when an INPUT file is at its end, else 0; 52 not
// open, 54 not an INPUT file.
func (m *Machine) FileEOF(num int32) (int32, int32) {
	f, rc := m.store.slot(num, 'r')
	if rc != 0 {
		return 0, rc
	}
	if f.pos >= len(f.text) {
		return -1, 0
	}
	return 0, 0
}

// FileLOF is wb_io.lof: the length in UTF-16 units (for a writer, its text so
// far); 52 not open.
func (m *Machine) FileLOF(num int32) (int32, int32) {
	f, rc := m.store.slot(num, 0)
	if rc != 0 {
		return 0, rc
	}
	return int32(len(f.text)), 0
}

// FreeFile is wb_io.freefile: the lowest number not open, or 67.
func (m *Machine) FreeFile() (int32, int32) {
	for i := 1; i <= StoreFiles; i++ {
		if m.store.open[i] == nil {
			return int32(i), 0
		}
	}
	return 0, 67
}

// FileKill is wb_io.kill (KILL name): 64 bad name, 55 open in any slot, 53
// missing.
func (m *Machine) FileKill(name []uint16) int32 {
	st := &m.store
	n, ok := StoreFileName(name)
	if !ok {
		return 64
	}
	if st.using(n, false) {
		return 55
	}
	content, exists := st.files[n]
	if !exists {
		return 53
	}
	delete(st.files, n)
	st.stored -= len(n) + len(content)
	return 0
}

// SaveData is wb_io.save_data: 5 when the key does not have 1..StoreKeyMax
// units, 61 past the quota.
func (m *Machine) SaveData(key, value []uint16) int32 {
	st := &m.store
	if len(key) < 1 || len(key) > StoreKeyMax {
		return 5
	}
	k := unitKey(key)
	old := 0
	if v, ok := st.data[k]; ok {
		old = len(key) + len(v)
	}
	delta := len(key) + len(value) - old
	if st.over(delta) {
		return 61
	}
	st.data[k] = append([]uint16(nil), value...)
	st.stored += delta
	return 0
}

// LoadData is wb_io.load_data: the value of key, empty for a missing key.
func (m *Machine) LoadData(key []uint16) []uint16 {
	return append([]uint16(nil), m.store.data[unitKey(key)]...)
}

// DeleteData is wb_io.delete_data: 5 when the key does not have
// 1..StoreKeyMax units; a missing key is no error.
func (m *Machine) DeleteData(key []uint16) int32 {
	st := &m.store
	if len(key) < 1 || len(key) > StoreKeyMax {
		return 5
	}
	k := unitKey(key)
	if v, ok := st.data[k]; ok {
		delete(st.data, k)
		st.stored -= len(key) + len(v)
	}
	return 0
}

// StoreUsed is the quota measure: the committed units plus the pend of the
// open writers.
func (m *Machine) StoreUsed() int { return m.store.stored + m.store.pending }

// StoreOut returns the committed store as a new Store. Open writers are not in
// it; at the end of a run call FileClose(0) first (P4b-30). Keys and texts
// become UTF-8, so a lone surrogate turns into U+FFFD as it does through JSON.
func (m *Machine) StoreOut() *Store {
	out := &Store{Data: make(map[string]string, len(m.store.data)), Files: make(map[string]string, len(m.store.files))}
	for k, v := range m.store.data {
		out.Data[UTF8(keyUnits(k))] = UTF8(v)
	}
	for n, c := range m.store.files {
		out.Files[n] = UTF8(c)
	}
	return out
}

// scanLine returns the line of t that starts at pos (up to the next LF, a CR
// right before the LF dropped) and the position after the LF.
func scanLine(t []uint16, pos int) ([]uint16, int) {
	end := pos
	for end < len(t) && t[end] != '\n' {
		end++
	}
	next := end
	if end < len(t) {
		next++
	}
	if end > pos && t[end-1] == '\r' {
		end--
	}
	return t[pos:end], next
}

// scanItem reads one INPUT # item of t from pos (CR-J6). It skips spaces, CRs
// and LFs (ok false at the end). A quoted item runs to the next quote or the
// end; any other item runs to a comma, CR or LF (numeric: also a space) and
// loses its trailing spaces. Then it skips spaces and consumes one comma,
// CR LF, CR or LF. JS: readItem in storage.js.
func scanItem(t []uint16, pos int, numeric bool) ([]uint16, int, bool) {
	for pos < len(t) && (t[pos] == ' ' || t[pos] == '\r' || t[pos] == '\n') {
		pos++
	}
	if pos >= len(t) {
		return nil, pos, false
	}
	var item []uint16
	if t[pos] == '"' {
		end := pos + 1
		for end < len(t) && t[end] != '"' {
			end++
		}
		item, pos = t[pos+1:end], min(end+1, len(t))
	} else {
		end := pos
		for end < len(t) && t[end] != ',' && t[end] != '\r' && t[end] != '\n' && !(numeric && t[end] == ' ') {
			end++
		}
		item, pos = t[pos:end], end
		for len(item) > 0 && item[len(item)-1] == ' ' {
			item = item[:len(item)-1]
		}
	}
	for pos < len(t) && t[pos] == ' ' {
		pos++
	}
	if pos < len(t) && t[pos] == ',' {
		pos++
	} else if pos < len(t) && t[pos] == '\r' {
		pos++
		if pos < len(t) && t[pos] == '\n' {
			pos++
		}
	} else if pos < len(t) && t[pos] == '\n' {
		pos++
	}
	return item, pos, true
}
