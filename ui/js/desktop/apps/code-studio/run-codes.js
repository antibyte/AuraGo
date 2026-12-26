/* What the codes of runs, projects, clones and ports mean, in one English sentence each. The server puts such a code into
   the answer to a request or, as reason_code, into a run. A label is { key, text, vars } for tr(): the key is made of the
   area and the code. Pure data without DOM access. Runs in the code-studio bundle (window.CodeStudioRunCodes) and under
   node (run-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunCodes = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const TEXTS = {
        // How a run ended, and why one could not start.
        run: {
            run_limit: 'As many programs are running as AuraGo allows: 8 in one workspace, 16 in all. Stop one of them.',
            run_active: 'This program is still running. Stop it first.',
            run_not_found: 'This run does not exist any more.',
            ssh_sessions_busy: 'This server already has four connections from Code Studio. Close a terminal or stop a program.',
            invalid_kind: 'The program could not be started because its launch entry is not valid.',
            invalid_entry: 'The program could not be started because its launch entry is not valid.',
            invalid_command: 'The command is empty, too long or contains characters that are not allowed.',
            invalid_cwd: 'The folder of this launch entry does not lie inside the workspace.',
            invalid_env: 'The environment of this launch entry is not valid. Names consist of letters, digits and underscores and do not start with AURAGO_.',
            start_refused: 'The workspace refused the start.',
            start_timeout: 'The workspace did not answer in time.',
            cwd_not_found: 'The folder {{name}} is missing.',
            command_not_found: '{{name}} is not installed here.',
            stop_incomplete: 'A part of the program is still running.',
            time_limit: 'Ended after 12 hours. No program runs longer here.',
            access_revoked: 'Ended because a setting does not allow running it.',
            server_shutdown: 'Ended because AuraGo was restarted.',
            container_stopped: 'The workspace was stopped.',
            container_not_running: 'The workspace was stopped.',
            container_changed: 'The workspace was replaced in the meantime.',
            connection_lost: 'The connection to the workspace broke off. It is not known whether the program is still running.',
            ssh_connection_lost: 'The connection to the workspace broke off. It is not known whether the program is still running.',
            exit_unknown: 'Ended. The exit code is not known.',
            tools_unavailable: 'The workspace did not say which tools it has.'
        },
        project: {
            template_unknown: 'This project template does not exist.',
            project_name_invalid: 'Use up to 49 lowercase letters, digits and hyphens for the name, for example my-app. A few names are reserved.',
            local_only: 'Desktop apps live in the local workspace.',
            apps_disabled: 'Own apps are switched off in the settings of the desktop.',
            app_exists: 'The desktop already has an app or a folder with this name. Choose another one.',
            app_invalid: 'The app cannot be published.',
            app_failed: 'The desktop could not add the app.',
            project_failed: 'The workspace could not create the folder.',
            invalid_path: 'Choose a folder inside the workspace. Links to other places are not followed.',
            target_not_empty: 'There is already something in this folder. Choose another one.',
            target_busy: 'Something else is being created in this folder. Wait until it is done.',
            permission_denied: 'The workspace does not allow a new folder here.',
            disk_full: 'The disk of this workspace is full.',
            git_not_installed: 'Git is not installed in this workspace.',
            workspace_timeout: 'The workspace took too long. Look whether the folder is there before you try again.',
            workspace_unavailable: 'The workspace did not answer.',
            app_permissions_new: 'The app asks for new permissions. Check them before you publish it.',
            app_manifest_changed: 'manifest.json has changed in the meantime. Try it again.'
        },
        // The reason that comes with app_invalid: what the author of a desktop app has to put right.
        app: {
            manifest_missing: 'The app needs a file manifest.json.',
            manifest_unusual: 'manifest.json must be a normal file.',
            manifest_large: 'manifest.json is larger than {{size}} KB.',
            manifest_json: 'manifest.json is not valid JSON.',
            id_invalid: 'The id in manifest.json needs 2 to 64 lowercase letters, digits, hyphens or underscores.',
            id_differs: 'The id in manifest.json must be the name of the folder: {{name}}.',
            name_missing: 'manifest.json has no name for the app.',
            permission_unknown: 'manifest.json asks for a permission that does not exist: {{name}}.',
            icon_unknown: 'The icon in manifest.json does not exist.',
            runtime_unknown: 'The runtime in manifest.json must be {{name}}.',
            entry_outside: 'The entry in manifest.json must be a file in the folder of the app.',
            entry_missing: 'The start page {{name}} does not exist or is empty.',
            folder_missing: 'There is no folder Apps/{{name}} on the desktop.',
            folder_full: 'The folder of the app has more than {{count}} entries. Move what does not belong to the app to another place.',
            app_large: 'The app has more than {{count}} files or {{size}} MB.',
            file_large: '{{name}} is larger than {{size}} MB.',
            app_changed: 'The app was changed while it was being read. Publish it again.'
        },
        clone: {
            clone_url_invalid: 'Use an https or ssh address, or user@host:path.',
            clone_credentials_in_url: 'The address must not contain a password or token. Save the login with Git in the terminal of the workspace, then clone without it.',
            clone_http_public: 'Use https for this server. Addresses with http work only for servers in your own network.',
            clone_branch_invalid: 'This is not a valid name of a branch or tag.',
            network_disabled: 'The local workspace has no network access. Allow it in the settings of Code Studio first.',
            network_not_yet: 'Network access is allowed now. The container gets it when it is replaced.',
            clone_stopped: 'The clone was stopped.',
            clone_has_submodules: 'The repository uses submodules. They were not fetched.',
            clone_ssh_missing: 'The workspace has no ssh program. Use an https address.',
            clone_host_key_changed: 'The SSH key of the server has changed. Find out why before you trust the new one.',
            clone_host_key_unknown: 'The SSH key of the server is not known yet. Connect to it once with ssh in the terminal of the workspace and check the key.',
            clone_certificate: 'The certificate of the server cannot be trusted.',
            clone_unreachable: 'The server does not answer. Check the address and the network of the workspace.',
            clone_protocol_refused: 'The server or the Git settings lead to an address with a protocol that is not allowed. Only https and ssh are.',
            clone_redirected: 'The server sends Git to another address. Use that address.',
            clone_auth_required: 'The repository needs a login, or it does not exist. Save the login with Git in the terminal of the workspace, or use an SSH address with a key.',
            clone_branch_not_found: 'The repository has no branch or tag with this name.',
            clone_not_found: 'There is no repository at this address, or you may not read it.',
            clone_interrupted: 'The connection broke off before the clone was complete.',
            clone_failed: 'Git could not clone the repository. Its output says why.'
        },
        port: {
            port_not_listening: 'No program of this workspace listens on this port.',
            port_not_loopback: 'The server does not take local connections. Let it listen on localhost.',
            port_refused: 'Nothing answers on this port. Has the server ended?',
            port_https: 'This server wants HTTPS. Start it with plain HTTP to see it here.',
            port_not_http: 'This program does not serve web pages.',
            port_timeout: 'The server did not answer in time.',
            port_connection_lost: 'The connection to the server was lost. Reload the page.',
            port_expired: 'The access to this port has ended. Open it again.',
            forbidden_origin: 'Only the page of this port may do this.',
            no_service_worker: 'Service workers do not run in this preview.',
            ports_busy: 'Too many connections to ports are open. Close a page and try again.',
            ports_too_many: 'Too many ports are open. Close one and try again.',
            ports_unsupported: 'Ports can only be found on Linux.',
            ports_unavailable: 'The ports could not be read.',
            port_forwarding_disabled: 'The SSH server does not allow port forwarding (AllowTcpForwarding).',
            tunnel_unavailable: 'The connection to the port could not be opened. The image of a local workspace needs Python 3 for it.',
            container_changed: 'The container of the workspace was replaced or stopped. Try again.',
            invalid_port: 'The port must be between 1 and 65535.',
            invalid_path: 'The path must start with a single slash.',
            port_redirect_blocked: 'The server redirects to AuraGo or another service on the same host. That page is not opened here.',
            port_redirect_invalid: 'The server redirects to an address that does not exist.',
            port_headers_too_large: 'The answer of the server has too many or too large headers.',
            code_studio_disabled: 'Code Studio is switched off.',
            unauthorized: 'You are signed out. Sign in again to open the port.',
            desktop_disabled: 'The desktop is switched off.',
            desktop_readonly: 'The desktop is read-only. Ports cannot be opened.',
            docker_disabled: 'Docker is switched off. The local workspace needs it.',
            docker_readonly: 'Docker is read-only. Ports of the local workspace cannot be opened.',
            invalid_json: 'The request could not be read. Reload Code Studio and try again.'
        }
    };
    const AREAS = Object.keys(TEXTS);

    // areas: the ones that are asked, in this order: 'run', 'project', 'clone', 'port' or a list of them. Some codes mean
    // something else in each. null when none of them knows the code.
    function codeLabel(code, areas = AREAS, vars = {}) {
        const name = String(code || '');
        const found = [].concat(areas).find(area => Object.hasOwn(TEXTS[area], name));
        return found ? { key: `codeStudio.${found}Error_${name}`, text: TEXTS[found][name], vars } : null;
    }

    // The same for a reason that comes with facts: { reason, name, count, size }. null too when a fact is missing that the sentence
    // needs.
    function reasonLabel(body, area) {
        const { reason, name = '', count = 0, size = 0 } = body || {};
        const vars = { name: String(name), count: Number(count) || 0, size: Number(size) || 0 };
        const found = codeLabel(reason, area, vars);
        return found && Array.from(found.text.matchAll(/\{\{(\w+)\}\}/g)).every(([, needed]) => vars[needed]) ? found : null;
    }

    return { AREAS, codeLabel, reasonLabel, codesOf: area => Object.keys(TEXTS[area]) };
});
