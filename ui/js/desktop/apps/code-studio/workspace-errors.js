    // What went wrong with a folder on another computer: the cause as a title, and what helps against it. The text of the
    // server stays out of the window; the console gets its status and code.

    // classifyError() knows the kinds that change what the studio does. A few codes of the server need words of their own.
    function workspaceErrorKind(err) {
        const code = String(err && err.code || '');
        if (['sftp_unavailable', 'inventory_unavailable', 'ssh_access_invalid', 'invalid_root', 'invalid_workspace'].includes(code)) return code;
        return WS_MODEL.classifyError(err);
    }

    function workspaceTrouble(kind, details) {
        const vars = Object.assign({ host: workspaceHostLabel(), path: '' }, details || {});
        const say = (title, text) => ({ kind, title, text });
        switch (kind) {
            case 'unreachable':
                return say(tr('codeStudio.workspaceNoAnswerTitle', '{{host}} does not answer', vars), tr('codeStudio.workspaceNoAnswer', 'Is the computer switched on and in the network? Check the address and the port as well.'));
            case 'auth':
                return say(tr('codeStudio.workspaceAuthTitle', '{{host}} refuses the sign-in', vars), tr('codeStudio.workspaceAuth', 'User name, password or key are wrong. Correct them in Quick Connect, then try again.'));
            case 'sftp_unavailable':
                return say(tr('codeStudio.workspaceSftpTitle', '{{host}} hands out no files', vars), tr('codeStudio.workspaceSftp', 'The sign-in works, but SFTP is off. Switch it on in the SSH server of that computer (Subsystem sftp).'));
            case 'unknown_host_key':
                return say(tr('codeStudio.workspaceNewKeyTitle', 'First connection to {{host}}', vars), tr('codeStudio.workspaceNewKey', 'Compare the key of the computer before you connect.'));
            case 'host_key_mismatch':
                return say(tr('codeStudio.workspaceKeyChangedTitle', '{{host}} shows another key than before', vars), tr('codeStudio.workspaceKeyChanged', 'That happens after a new installation. It can also mean that another computer pretends to be this one, so Code Studio does not connect.'));
            case 'ssh_access_invalid':
                return say(tr('codeStudio.workspaceAccessTitle', 'The sign-in for {{host}} is incomplete', vars), tr('codeStudio.workspaceAccess', 'Add the user name and the password or key in Quick Connect, then try again.'));
            case 'device_not_found':
                return say(tr('codeStudio.workspaceDeviceGoneTitle', 'This computer is no longer saved'), tr('codeStudio.workspaceDeviceGone', 'It was removed from the list. Choose another one or add it again.'));
            case 'remote_scope_required':
                return say(tr('codeStudio.workspaceScopeTitle', 'No permission for other computers'), tr('codeStudio.workspaceScope', 'This access may not open SSH connections. Sign in to AuraGo in the browser instead.'));
            case 'inventory_unavailable':
                return say(tr('codeStudio.workspaceInventoryTitle', 'The list of computers is not available'), tr('codeStudio.workspaceInventory', 'AuraGo cannot open its device database. Restart AuraGo; if that does not help, the log names the reason.'));
            case 'vault':
                return say(tr('codeStudio.workspaceVaultTitle', 'AuraGo cannot keep a password yet'), tr('codeStudio.workspaceVault', 'The vault is not set up. Set the master key for AuraGo, then add the computer again.'));
            case 'passphrase_required':
                return say(tr('codeStudio.workspacePassphraseTitle', 'The key has a passphrase'), tr('codeStudio.workspacePassphrase', 'Enter the passphrase of this key.'));
            case 'invalid_private_key':
                return say(tr('codeStudio.workspaceBadKeyTitle', 'The key cannot be read'), tr('codeStudio.workspaceBadKey', 'Check the passphrase, and that this is the private key, not the one that ends in .pub.'));
            case 'not_directory':
                return say(tr('codeStudio.workspaceNoFolderTitle', '{{path}} is not a folder', vars), tr('codeStudio.workspaceNoFolderText', 'Choose the folder around it.'));
            case 'not_found':
            case 'invalid_root':
                return say(tr('codeStudio.workspaceFolderGoneTitle', '{{path}} does not exist', vars), tr('codeStudio.workspaceFolderGone', 'The folder was moved, renamed or deleted. Choose another one.'));
            case 'workspace_not_found':
                return say(tr('codeStudio.workspaceGoneTitle', 'This SSH folder is no longer saved'), tr('codeStudio.workspaceGone', 'Open it again through the dialog for SSH folders.'));
            default:
                return say(tr('codeStudio.auraFailed', 'That did not work.'), tr('codeStudio.workspaceTryAgain', 'Try again. If it stays like this, the log of AuraGo names the reason.'));
        }
    }

    // Cause and remedy as a notice. It stays, because the user has to do something about it.
    function showWorkspaceTrouble(kind, remedy) {
        const { title, text } = workspaceTrouble(kind);
        showNotice({ text: title, detail: remedy || text, tone: 'danger', stays: true });
    }

    // The same in one line, for the foot of the dialog.
    function workspaceErrorText(kind, details) {
        const { title, text } = workspaceTrouble(kind, details);
        return (/[.!?]$/.test(title) ? title : title + '.') + ' ' + text;
    }

    function logWorkspaceError(what, err) {
        console.warn('[code-studio] ' + what + ':', err && err.status || 0, err && err.code || err && err.name || '');
    }
