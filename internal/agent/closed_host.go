package agent

import (
	"context"
	"net"
	"slices"
	"strconv"

	"aurago/internal/inventory"
	"aurago/internal/remote"
)

// RemoteFileTools reach the files of other machines: by SSH, and through the remote program
// of AuraGo that runs there.
var RemoteFileTools = []string{"transfer_remote_file", "remote_control", "remote_control_devices", "remote_control_shell", "remote_control_files", "remote_control_desktop"}

// openRemoteOperations tell about a device or end its access. They get to no file.
var openRemoteOperations = []string{"list_devices", "device_status", "sysinfo", "revoke_device"}

// checkClosedHost refuses a call to the machine that is closed for this run, see
// remote.ClosedHost. The device decides, not what the call names. Like checkClosedFolder, it
// runs before an approval can be asked for: an approved action has lost the limits of the
// turn. A device that is not found is left to the tool.
func checkClosedHost(ctx context.Context, tc ToolCall, dc *DispatchContext) *ToolDispatchResult {
	if dc == nil || !slices.Contains(RemoteFileTools, tc.Action) || !remote.HasClosedHost(ctx) {
		return nil
	}
	var closed error
	switch {
	case tc.Action == "transfer_remote_file":
		if dc.InventoryDB == nil {
			return nil
		}
		device, err := inventory.GetDeviceByIDOrName(dc.InventoryDB, decodeRemoteFileTransferArgs(tc).ServerID)
		if err != nil {
			return nil
		}
		access, err := resolveDeviceSSHAccess(device, dc.InventoryDB, dc.Vault)
		if err != nil {
			return nil
		}
		closed = remote.CheckClosedAddress(ctx, net.JoinHostPort(access.Host, strconv.Itoa(access.Port)))
	case !slices.Contains(openRemoteOperations, tc.Operation):
		if dc.RemoteHub == nil || dc.RemoteHub.DB() == nil {
			return nil
		}
		id, err := resolveRemoteDevice(dc.RemoteHub, tc)
		if err != nil {
			return nil
		}
		device, err := remote.GetDevice(dc.RemoteHub.DB(), id)
		if err != nil {
			return nil
		}
		closed = remote.CheckClosedDevice(ctx, device)
	}
	if closed == nil {
		return nil
	}
	return actionPolicyRefusal("closed_host", closed.Error(), ToolResultDenied)
}
