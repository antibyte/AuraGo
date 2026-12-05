package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// User calls are lowered in Task B10, which replaces this file.

func (fs *fnState) userCall(c *sema.Call) (*ir.Value, types.Type) {
	panic(internalf("calls of %s are lowered in Task B10", c.Proc.Name))
}
