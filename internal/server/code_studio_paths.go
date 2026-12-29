package server

// All traversal stays relative to open, no-follow directory descriptors. A
// symlink exchanged after validation can never redirect an operation outside
// the workspace. Python 3 and GNU grep belong to the managed runtime.
func codeStudioPathCommand(operation, path string, args ...string) []string {
	return append([]string{"python3", "-c", codeStudioPathScript, codeStudioWorkspaceRoot, operation, path}, args...)
}

// The kinds of things at a path, as the path script and the answers name them.
const (
	codeStudioThingFile    = "file"
	codeStudioThingFolder  = "folder"
	codeStudioThingLink    = "link"
	codeStudioThingSpecial = "special" // a pipe, a socket or a device
)

const codeStudioPathScript = `import base64, errno, fnmatch, json, os, stat, subprocess, sys
root, operation, target = sys.argv[1:4]
directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW

def parts(path):
    relative = os.path.relpath(path, root)
    if relative == '.':
        return []
    result = relative.split('/')
    if any(p in ('', '.', '..') for p in result):
        raise ValueError('invalid workspace path')
    return result

def directory(names, create=False):
    fd = os.open(root, directory_flags)
    try:
        for name in names:
            if create:
                try:
                    os.mkdir(name, 0o700, dir_fd=fd)
                except FileExistsError:
                    pass
            child = os.open(name, directory_flags, dir_fd=fd)
            os.close(fd)
            fd = child
        return fd
    except BaseException:
        os.close(fd)
        raise

def remove(parent, name):
    entry = os.stat(name, dir_fd=parent, follow_symlinks=False)
    if not stat.S_ISDIR(entry.st_mode):
        os.unlink(name, dir_fd=parent)
        return
    fd = os.open(name, directory_flags, dir_fd=parent)
    try:
        opened = os.fstat(fd)
        with os.scandir(fd) as children:
            for child in children:
                remove(fd, child.name)
        current = os.stat(name, dir_fd=parent, follow_symlinks=False)
        if (opened.st_dev, opened.st_ino) != (current.st_dev, current.st_ino):
            raise ValueError('directory changed during deletion')
        os.rmdir(name, dir_fd=parent)
    finally:
        os.close(fd)

def kind(info):
    if stat.S_ISREG(info.st_mode):
        return 'file'
    if stat.S_ISDIR(info.st_mode):
        return 'folder'
    return 'link' if stat.S_ISLNK(info.st_mode) else 'special'

def look(names, maximum):
    # What stands there, without following a link, and the content of a file up to the maximum.
    try:
        parent = directory(names[:-1])
    except (FileNotFoundError, NotADirectoryError):
        return {}
    try:
        info = os.stat(names[-1], dir_fd=parent, follow_symlinks=False) if names else os.fstat(parent)
        found = {'type': kind(info), 'mode': stat.S_IMODE(info.st_mode), 'size': info.st_size}
        content = None
        if found['type'] == 'link':
            content = os.fsencode(os.readlink(names[-1], dir_fd=parent))
        elif found['type'] == 'file':
            found['modified'] = info.st_mtime_ns
            if info.st_size <= maximum:
                with os.fdopen(os.open(names[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent), 'rb') as source:
                    content = source.read(maximum + 1)
                if len(content) > maximum:
                    raise ValueError('the file grew while it was read')
        if content is not None:
            found['size'] = len(content)
            found['content'] = base64.b64encode(content).decode()
        return found
    except FileNotFoundError:
        return {}
    finally:
        os.close(parent)

def standing(parent, name):
    try:
        return os.stat(name, dir_fd=parent, follow_symlinks=False)
    except FileNotFoundError:
        return None

def move(names, destination, replace):
    parent = directory(names[:-1])
    try:
        source = os.stat(names[-1], dir_fd=parent, follow_symlinks=False) # before any folder is created
        if names == destination:
            return
        other = directory(destination[:-1], True)
        try:
            name, new = names[-1], destination[-1]
            found = standing(other, new)
            if not found:
                try:
                    return move_to_free(parent, name, other, new)
                except FileExistsError:
                    found = standing(other, new)
            if found and (not replace or stat.S_ISDIR(source.st_mode) or stat.S_ISDIR(found.st_mode)):
                # Where upper and lower case do not matter, a file is found under its own new
                # name. The folder lists only the name that it has.
                if not os.path.samestat(source, found) or new in os.listdir(other):
                    print(kind(found))
                    sys.exit(73)
            os.rename(name, new, src_dir_fd=parent, dst_dir_fd=other)
        finally:
            os.close(other)
    finally:
        os.close(parent)

def move_to_free(parent, name, other, new):
    # One step of the kernel, which replaces nothing. A folder of Windows or macOS in the
    # container does not offer it (EINVAL): there a file that gets the new name between the
    # look before and this rename is lost.
    import ctypes
    try:
        rename = ctypes.CDLL(None, use_errno=True).renameat2
    except (AttributeError, OSError):
        rename = None
    if rename:
        if rename(parent, os.fsencode(name), other, os.fsencode(new), 1) == 0: # RENAME_NOREPLACE
            return
        code = ctypes.get_errno()
        if code not in (errno.EINVAL, errno.ENOSYS, errno.ENOTSUP):
            raise OSError(code, os.strerror(code), new)
    os.rename(name, new, src_dir_fd=parent, dst_dir_fd=other)

def open_file(path):
    pending, resolved, hops = parts(path), [], 0
    fd = directory([])
    try:
        while pending:
            name = pending.pop(0)
            if name in ('', '.'):
                continue
            if name == '..':
                if not resolved:
                    raise ValueError('symlink escapes workspace')
                resolved.pop()
                child = directory(resolved)
                os.close(fd)
                fd = child
                continue
            info = os.stat(name, dir_fd=fd, follow_symlinks=False)
            if stat.S_ISLNK(info.st_mode):
                hops += 1
                if hops > 16:
                    raise ValueError('symlink loop')
                link = os.readlink(name, dir_fd=fd)
                if link.startswith('/'):
                    if not link.startswith(root.rstrip('/') + '/'):
                        raise ValueError('symlink escapes workspace')
                    link = link[len(root.rstrip('/')) + 1:]
                    resolved = []
                    child = directory([])
                    os.close(fd)
                    fd = child
                pending = link.split('/') + pending
                continue
            child = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | (os.O_DIRECTORY if pending else os.O_NONBLOCK), dir_fd=fd)
            os.close(fd)
            fd = child
            resolved.append(name)
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise ValueError('not a regular file')
        return os.dup(fd), root.rstrip('/') + '/' + '/'.join(resolved)
    finally:
        os.close(fd)

def search_file(fd, path, options, remaining):
    include, exclude = options['include'], options['exclude']
    if include and not fnmatch.fnmatchcase(os.path.basename(path), include):
        return
    if exclude and fnmatch.fnmatchcase(os.path.basename(path), exclude):
        return
    args = options['args']
    with subprocess.Popen([args[0], '-m', str(remaining[0])] + args[1:], stdin=fd, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
        try:
            while True:
                line = process.stdout.readline(1024 * 1024 + 1)
                if not line:
                    break
                remaining[0] -= 1
                if len(line) > 1024 * 1024:
                    if not options.get('allowPartial'):
                        raise ValueError('search result line exceeds 1 MiB')
                    # Discard the whole match, including any suffix resembling a new grep record.
                    options['oversized'] = True
                    while line and not line.endswith(b'\n'):
                        line = process.stdout.readline(65536)
                    continue
                record = os.fsencode(path) + b'\0' + line.rstrip(b'\n') + b'\n'
                if len(record) > remaining[1]:
                    if not options.get('allowPartial'):
                        raise ValueError('search output exceeds 16 MiB')
                    options['oversized'] = True
                    continue
                remaining[1] -= len(record)
                options['records'].extend(record)
            error = process.stderr.read(65536)
            if process.wait() not in (0, 1):
                raise ValueError(error.decode('utf-8', 'replace'))
        finally:
            if process.poll() is None:
                process.kill()

def search(fd, path, options, remaining):
    # Open regular files ourselves. grep reads the descriptor as stdin and
    # never traverses a path; its filename is framed separately with NUL.
    with os.scandir(fd) as children:
        for entry in children:
            if remaining[0] <= 0:
                break
            logical = path.rstrip('/') + '/' + entry.name
            child = None
            try:
                child = os.open(entry.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
                mode = os.fstat(child).st_mode
                if stat.S_ISDIR(mode):
                    if not options['exclude'] or not fnmatch.fnmatchcase(entry.name, options['exclude']):
                        search(child, logical, options, remaining)
                elif stat.S_ISREG(mode):
                    search_file(child, logical, options, remaining)
            except OSError as error:
                # Never turn an unreadable root or a grep execution failure into a successful search.
                if child is None and error.errno in (errno.EACCES, errno.EPERM) and options.get('allowPartial'):
                    options['skippedUnreadable'] = True
                elif error.errno not in (errno.ENOENT, errno.ELOOP, errno.ENOTDIR):
                    raise
            finally:
                if child is not None:
                    os.close(child)

try:
    names = parts(target)
    if operation in ('probe', 'read', 'stream'):
        fd, physical = open_file(target)
        with os.fdopen(fd, 'rb') as source:
            info = os.fstat(source.fileno())
            if operation != 'read':
                sys.stdout.buffer.write(('%d|%d\n' % (info.st_size, info.st_mtime)).encode() + os.fsencode(physical) + b'\0')
            if operation == 'stream':
                # Exactly the announced size, also of a file that keeps growing.
                left = info.st_size
                while left > 0:
                    chunk = source.read(min(left, 262144))
                    if not chunk:
                        break
                    sys.stdout.buffer.write(chunk)
                    left -= len(chunk)
            elif operation == 'read':
                maximum = int(sys.argv[4])
                content = source.read(maximum + 1)
                if len(content) > maximum:
                    raise ValueError('file exceeds size limit')
                sys.stdout.buffer.write(base64.b64encode(content))
    elif operation == 'look':
        print(json.dumps(look(names, int(sys.argv[4]))))
    elif operation in ('move', 'delete') and not names:
        raise ValueError('cannot change workspace root')
    elif operation == 'delete':
        parent = directory(names[:-1])
        try:
            remove(parent, names[-1])
        finally:
            os.close(parent)
    elif operation == 'move':
        destination = parts(sys.argv[4])
        if not destination:
            raise ValueError('cannot replace workspace root')
        move(names, destination, sys.argv[5:] == ['replace'])
    elif operation == 'search':
        options = json.loads(sys.argv[4])
        parent = directory(names[:-1])
        try:
            fd = os.open(names[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent) if names else os.dup(parent)
            try:
                mode = os.fstat(fd).st_mode
                # Docker combines stdout and stderr. Keep bounded match text out of diagnostics on failure.
                options['records'] = bytearray()
                remaining = [options['limit'], 16 * 1024 * 1024]
                if stat.S_ISDIR(mode):
                    search(fd, target, options, remaining)
                elif stat.S_ISREG(mode):
                    search_file(fd, target, options, remaining)
                else:
                    raise ValueError('not a regular file or directory')
                sys.stdout.buffer.write(options['records'])
                if options.get('oversized'):
                    sys.exit(5 if options.get('skippedUnreadable') else 4)
                if options.get('skippedUnreadable'):
                    sys.exit(3)
            finally:
                os.close(fd)
        finally:
            os.close(parent)
    else:
        fd = directory(names, operation == 'mkdir')
        try:
            if operation == 'list':
                with os.scandir(fd) as children:
                    for entry in children:
                        info = entry.stat(follow_symlinks=False)
                        letter = 'd' if stat.S_ISDIR(info.st_mode) else 'f'
                        prefix = '%s|%d|%.9f|' % (letter, info.st_size, info.st_mtime)
                        sys.stdout.buffer.write(prefix.encode() + os.fsencode(target.rstrip('/') + '/' + entry.name) + b'\0')
            elif operation != 'mkdir':
                raise ValueError('unknown workspace operation')
        finally:
            os.close(fd)
except Exception as error:
    print(str(error), file=sys.stderr)
    sys.exit(2)
`
