package interp

import "aurago/internal/wasbas/host"

// ioCall performs one wb_io import (P4c Part 0 section 8.2, Part J) on the
// store of mc; mediaCall has recorded it. A Stmt row raises its error at the
// statement id in the last argument, or records it for wb.err_take in a
// catchable module (stmtValue); a String result is then "".
func (it *interp) ioCall(mc *host.Machine, idx int, args []any) []any {
	switch idx {
	case host.IdxIoOpen:
		return it.stmtErr(mc.FileOpen(argU16(args, 0), argI32(args, 1), argI32(args, 2)), args)
	case host.IdxIoClose:
		mc.FileClose(argI32(args, 0))
	case host.IdxIoWrite:
		return it.stmtErr(mc.FileWrite(argI32(args, 0), argU16(args, 1)), args)
	case host.IdxIoZone:
		return it.stmtErr(mc.FileZone(argI32(args, 0)), args)
	case host.IdxIoReadLine:
		s, rc := mc.FileReadLine(argI32(args, 0))
		return it.stmtStr(s, rc, args)
	case host.IdxIoReadItem:
		s, rc := mc.FileReadItem(argI32(args, 0), argI32(args, 1) != 0)
		return it.stmtStr(s, rc, args)
	case host.IdxIoEOF:
		v, rc := mc.FileEOF(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxIoLOF:
		v, rc := mc.FileLOF(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxIoFreeFile:
		v, rc := mc.FreeFile()
		return it.stmtValue(v, rc, args)
	case host.IdxIoKill:
		return it.stmtErr(mc.FileKill(argU16(args, 0)), args)
	case host.IdxIoSaveData:
		return it.stmtErr(mc.SaveData(argU16(args, 0), argU16(args, 1)), args)
	case host.IdxIoLoadData:
		return []any{it.newStr(mc.LoadData(argU16(args, 0)))}
	case host.IdxIoDeleteData:
		return it.stmtErr(mc.DeleteData(argU16(args, 0)), args)
	}
	return nil
}

// stmtErr finishes a Stmt row without a result: no value, or the error that
// stmtValue raises or records.
func (it *interp) stmtErr(rc int32, args []any) []any {
	if rc != 0 {
		it.stmtValue(0, rc, args)
	}
	return nil
}

// stmtStr finishes a Stmt row with a String result: the text, or "" after
// stmtValue recorded the error in a catchable module.
func (it *interp) stmtStr(u []uint16, rc int32, args []any) []any {
	if rc != 0 {
		it.stmtValue(0, rc, args)
		u = nil
	}
	return []any{it.newStr(u)}
}

// argU16 is the UTF-16 text of a String argument; the host copies what it
// keeps.
func argU16(args []any, i int) []uint16 { return args[i].(*strObj).u }
