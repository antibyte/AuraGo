/* The two programs of test-helpers.js for Python: a plugin for pytest, and a runner for unittest. They need Python 3.6 or later
   and hand their lines over as test-events.js describes them. A test is named as pytest names it, for both of them:
   tests/test_main.py::ReadTest::test_a[case]. Without an argument they look for tests as the tool does by itself. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestHelpersPython = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const SHARED = String.raw`
import json, linecache, os, pprint, re, sys

KEY = '@KEY@'
CWD = os.getcwd()
os.environ.pop('CS_TEST_HELPER', None)
pipe = os.dup(1)
numbers = {}
counts = {'failed': 0}


def cut(text, most):
    return text if len(text) <= most else text[:most] + '...'


def tell(**event):
    """One event for the page. The server passes on lines of up to 64 KB in one piece, so long texts give way."""
    counts['failed'] += event.get('type') == 'end' and event.get('state') == 'failed'
    for most in (16000, 8000, 4000, 1500, 500, 100):
        small = {name: cut(value, most) if name == 'text' else value for name, value in event.items()}
        if event.get('failure'):
            small['failure'] = {name: cut(value, most) if isinstance(value, str) else value for name, value in event['failure'].items()}
        line = ('\x1eaurago-test:' + KEY + ' ' + json.dumps(small) + '\n').encode('ascii')
        if len(line) < 60000:
            break
    # What was printed before belongs before it.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.flush()
        except Exception:
            pass
    while line:
        try:
            line = line[os.write(pipe, line):]
        except BlockingIOError:
            pass


def file_of(name):
    """A file as seen from the folder of the project. One outside of it keeps its whole name."""
    if not name:
        return ''
    name = os.path.normpath(os.path.join(CWD, str(name)))
    inside = os.path.relpath(name, CWD) if os.path.splitdrive(name)[0] == os.path.splitdrive(CWD)[0] else name
    return (name if inside.startswith('..') else inside).replace(os.sep, '/')


def def_line(name, line):
    """Python counts from the first decorator."""
    for at in range(line, line + 50):
        if re.match(r'\s*(async\s+)?def\s', linecache.getline(str(name), at)):
            return at
    return line


def show(value, other):
    if isinstance(value, str) and isinstance(other, str) and '\n' in value + other:
        return value
    try:
        return pprint.pformat(value, width=80)
    except Exception:
        return object.__repr__(value)


def sides(left, right):
    return {'actual': show(left, right), 'expected': show(right, left), 'labels': ['left', 'right']}


def numbered(ident):
    """Which one a test is among those of the same name in the same place: 1 for almost all."""
    key = json.dumps([ident['file'], ident['path'], ident['name']])
    numbers[key] = numbers.get(key, 0) + 1
    return dict(ident, n=numbers[key]) if numbers[key] > 1 else ident
`;

    const PYTEST = String.raw`
tell(type='run', cwd=CWD)
try:
    import pytest
except ImportError:
    sys.stderr.write(sys.executable + ': No module named pytest\n')
    tell(type='notice', code='tool_missing', tool='pytest', text='')
    sys.exit(1)


class Plugin:
    def __init__(self):
        self.compared = None
        self.reports = []
        self.ident = None
        self.root = CWD
        self.told = self.broken = False

    def pytest_configure(self, config):
        self.root = str(getattr(config, 'rootpath', None) or config.rootdir)

    def ident_of(self, nodeid, location=None):
        """Values of a parametrized test may hold everything, also '::' and '/'."""
        file, _, rest = nodeid.partition('::')
        plain, bracket, values = rest.partition('[')
        names = plain.split('::')
        path, name = (names, bracket + values) if bracket else (names[:-1], names[-1])
        name_of = os.path.join(self.root, file)
        # A test may come from a class in another file.
        line = 0
        if location and location[1] is not None and file_of(os.path.join(self.root, location[0])) == file_of(name_of):
            line = def_line(name_of, location[1] + 1)
        return {'name': name, 'path': path, 'file': file_of(name_of), 'line': line}

    @pytest.hookimpl(tryfirst=True)
    def pytest_runtest_logstart(self, nodeid, location):
        self.reports, self.compared = [], None
        self.ident = numbered(self.ident_of(nodeid, location))
        tell(type='start', **self.ident)

    def pytest_assertrepr_compare(self, config, op, left, right):
        self.compared = (op, left, right)

    @pytest.hookimpl(hookwrapper=True)
    def pytest_runtest_makereport(self, item, call):
        outcome = yield
        report = outcome.get_result()
        if call.excinfo is not None and report.failed:
            report.cs_failure = self.failure_of(item, call.excinfo, report)
        self.compared = None

    def failure_of(self, item, excinfo, report):
        message = excinfo.exconly(tryshort=True)
        file = file_of(getattr(item, 'path', None) or item.fspath)
        places = [(file_of(entry.path), entry.lineno + 1) for entry in excinfo.traceback]
        mine = [place for place in places if place[0] == file] or places or [('', 0)]
        failure = {'message': message, 'file': mine[-1][0], 'line': mine[-1][1], 'stack': str(report.longreprtext)}
        if self.compared and excinfo.errisinstance(AssertionError):
            op, left, right = self.compared
            try:
                belongs = ' ' + op + ' ' in message and repr(left)[:8] in message
            except Exception:
                belongs = False
            # Of the other comparisons the message says all there is to say.
            if belongs and op in ('==', 'is'):
                failure.update(sides(left, right))
        return failure

    @pytest.hookimpl(tryfirst=True)
    def pytest_runtest_logreport(self, report):
        if hasattr(report, 'context') and self.ident:
            # A subtest of pytest 9 or of the plugin pytest-subtests: a case below its test.
            name = getattr(report, 'sub_test_description', None) or getattr(report, '_sub_test_description', None)
            ident = dict(self.ident, path=self.ident['path'] + [self.ident['name']], groups=len(self.ident['path']), name=name() if name else str(report.context))
            tell(type='end', state=self.state_of(report), ms=report.duration * 1000, failure=self.failure_in(report), **numbered(ident))
        elif report.outcome == 'rerun':
            self.reports = []
        else:
            self.reports.append(report)

    def state_of(self, report):
        return 'failed' if report.failed else 'skipped' if report.skipped else 'passed'

    def failure_in(self, report):
        if not report.failed:
            return None
        if getattr(report, 'cs_failure', None):
            return report.cs_failure
        # A process of pytest-xdist has sent it: only the text is left.
        crash = getattr(report.longrepr, 'reprcrash', None)
        text = str(report.longreprtext)
        return {'message': crash.message if crash else text, 'file': file_of(crash.path) if crash else '', 'line': crash.lineno if crash else 0, 'stack': text}

    def pytest_runtest_logfinish(self, nodeid, location):
        reports, ident = self.reports, self.ident
        self.reports, self.ident = [], None
        if not reports or not ident:
            return
        self.told = True
        output = reports[-1].capstdout + reports[-1].capstderr + reports[-1].caplog
        if output:
            tell(type='output', text=output, **ident)
        worst = next((report for state in ('failed', 'skipped') for report in reports if self.state_of(report) == state), reports[0])
        tell(type='end', state=self.state_of(worst), ms=sum(report.duration for report in reports) * 1000, reason=self.reason_of(worst), failure=self.failure_in(worst), **ident)

    def reason_of(self, report):
        if not report.skipped:
            return None
        if hasattr(report, 'wasxfail'):
            return re.sub('^reason: ', '', report.wasxfail)
        return re.sub('^Skipped: ', '', str(report.longrepr[2])) if isinstance(report.longrepr, tuple) else None

    def pytest_collectreport(self, report):
        if not report.failed:
            return
        self.told = self.broken = True
        file = file_of(os.path.join(self.root, report.nodeid.partition('::')[0]))
        text = str(report.longreprtext)
        line = 0
        for name, number in re.findall(r'(?m)^(?:E\s+)?(?:File ")?([^"\n:]+)(?:", line |:)(\d+)', text):
            if file in (file_of(name), file_of(os.path.join(self.root, name))):
                line = int(number)
        # What Python and pytest did to load the file helps nobody.
        text = re.sub(r'(?m)^(?:/|<|\.\.|[A-Za-z]:)[^\n]*: in [^\n]+\n(?:    [^\n]*\n)*', '', text)
        tell(type='notice', code='collection_error', text=text, file=file, line=line)

    def pytest_sessionfinish(self, session, exitstatus):
        if int(exitstatus) == 5 and not self.told:
            tell(type='notice', code='no_tests', text='')


sys.argv = ['pytest'] + sys.argv[1:]
plugin = Plugin()
code = int(pytest.main(sys.argv[1:], plugins=[plugin]))
# 2 is also the answer to modules that cannot be loaded; without one, the run was stopped.
if code == 4:
    tell(type='notice', code='run_error', text='', file='', line=0)
if code in (0, 1, 4, 5) or code == 2 and plugin.broken:
    tell(type='finish', **counts)
sys.exit(code)
`;

    const UNITTEST = String.raw`
import inspect, time, unittest
from unittest.case import _SubTest


def ident_of(test):
    kind = type(test)
    file = file_of(getattr(sys.modules.get(kind.__module__), '__file__', ''))
    name = getattr(test, '_testMethodName', None)
    if name is None or isinstance(test, unittest.FunctionTestCase):
        return {'name': test.id(), 'path': [], 'file': file, 'line': 0}
    try:
        code = inspect.unwrap(getattr(kind, name)).__code__
        # A test may come from a class in another file.
        line = def_line(code.co_filename, code.co_firstlineno) if file_of(code.co_filename) == file else 0
    except Exception:
        line = 0
    return {'name': name, 'path': kind.__qualname__.split('.'), 'file': file, 'line': line}


def is_unittest(frame):
    return '__unittest' in frame.f_globals


def failure_of(test, error):
    """Has to come before what unittest does with the error: it takes the frames of its own out of the trace."""
    kind, value, trace = error
    file = ident_of(test)['file'] if hasattr(test, '_testMethodName') else ''
    message = str(value) if issubclass(kind, AssertionError) and str(value) else (kind.__name__ + ': ' + str(value)).rstrip(': ')
    failure = {'message': message, 'file': '', 'line': 0}
    places, compared = [], None
    while trace:
        frame = trace.tb_frame
        if not is_unittest(frame):
            places.append((file_of(frame.f_code.co_filename), trace.tb_lineno))
        elif compared is None and not frame.f_code.co_name.startswith('assertNot') and 'first' in frame.f_locals and 'second' in frame.f_locals:
            compared = sides(frame.f_locals['first'], frame.f_locals['second'])
        trace = trace.tb_next
    mine = [place for place in places if place[0] == file] or places
    if mine:
        failure['file'], failure['line'] = mine[-1]
    if compared and issubclass(kind, AssertionError):
        failure.update(compared)
    return failure


class Copy:
    """Passes on what a test prints and keeps it for the page."""

    def __init__(self, stream):
        self.stream, self.parts, self.length = stream, [], 0

    def write(self, text):
        if self.length < 16000:
            self.parts.append(text)
            self.length += len(text)
        return self.stream.write(text)

    def writelines(self, lines):
        for line in lines:
            self.write(line)

    def __getattr__(self, name):
        return getattr(self.stream, name)


class Result(unittest.TextTestResult):
    test_now = None

    def startTest(self, test):
        super().startTest(test)
        if isinstance(test, unittest.loader._FailedTest):
            return
        self.test_now, self.began = numbered(ident_of(test)), time.perf_counter()
        self.state = self.failure = self.reason = None
        tell(type='start', **self.test_now)
        self.streams = sys.stdout, sys.stderr
        self.copies = sys.stdout, sys.stderr = Copy(sys.stdout), Copy(sys.stderr)

    def stopTest(self, test):
        if self.test_now:
            if (sys.stdout, sys.stderr) == self.copies:
                sys.stdout, sys.stderr = self.streams
            took = (time.perf_counter() - self.began) * 1000
            text = ''.join(self.copies[0].parts + self.copies[1].parts)
            if text:
                tell(type='output', text=text, **self.test_now)
            if self.state:
                tell(type='end', state=self.state, ms=took, reason=self.reason, failure=self.failure, **self.test_now)
        self.test_now = None
        super().stopTest(test)

    def not_loaded(self, test, error):
        """A module that cannot be loaded, or setUpClass and setUpModule: there are no results for the tests in it."""
        text = str(error[1]) if 'Traceback' in str(error[1]) else self._exc_info_to_string(error, test)
        frame = r'(?m)^  File "([^"\n]+)", line (\d+).*\n(?:    .*\n?)*'
        inside = lambda name: name[:1] not in '/<' and name[1:2] != ':'
        places = [(file_of(name), int(line)) for name, line in re.findall(frame, text)]
        file, line = ([place for place in places if inside(place[0])] or [('', 0)])[-1]
        text = re.sub(frame, lambda found: found.group(0) if inside(file_of(found.group(1))) else '', text)
        tell(type='notice', code='collection_error', text=text, file=file, line=line)

    def fails(self, test, err, add):
        if isinstance(test, unittest.loader._FailedTest) or not hasattr(test, '_testMethodName'):
            add(test, err)
            self.not_loaded(test, err)
            return
        failure = failure_of(test, err)
        add(test, err)
        self.state = 'failed'
        self.failure = self.failure or dict(failure, stack=self._exc_info_to_string(err, test))

    def addError(self, test, err):
        self.fails(test, err, super().addError)

    def addFailure(self, test, err):
        self.fails(test, err, super().addFailure)

    def addSuccess(self, test):
        super().addSuccess(test)
        self.state = self.state or 'passed'

    def addExpectedFailure(self, test, err):
        super().addExpectedFailure(test, err)
        self.state, self.reason = 'skipped', 'expected failure'

    def addUnexpectedSuccess(self, test):
        super().addUnexpectedSuccess(test)
        self.state = 'failed'
        self.failure = {'message': 'unexpected success', 'file': '', 'line': 0, 'stack': ''}

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        if isinstance(test, _SubTest):
            self.case(test, 'skipped', None)
        elif self.test_now:
            self.state, self.reason = self.state or 'skipped', reason

    def addSubTest(self, test, subtest, err):
        failure = failure_of(test, err) if err else None
        super().addSubTest(test, subtest, err)
        if err:
            failure['stack'] = self._exc_info_to_string(err, test)
        self.case(subtest, 'failed' if err else 'passed', failure)
        if err:
            self.state = 'failed'

    def case(self, subtest, state, failure):
        if self.test_now:
            # It runs only with all of its test. The names before that one are classes.
            classes = self.test_now['path']
            ident = dict(self.test_now, path=classes + [self.test_now['name']], groups=len(classes), name=subtest._subDescription())
            tell(type='end', state=state, failure=failure, **numbered(ident))


def module_of(file):
    """The folder a module is imported from, and its name there. As in a search, no further up than the project."""
    folder, name = os.path.split(os.path.abspath(file))
    names = [name[:-3] if name.endswith('.py') else name]
    while folder != CWD and os.path.isfile(os.path.join(folder, '__init__.py')):
        folder, last = os.path.split(folder)
        names.insert(0, last)
    return folder, '.'.join(names)


class Loader(unittest.TestLoader):
    def discover(self, start_dir, pattern='test*.py', top_level_dir=None):
        wanted = sys.argv[1:]
        if not wanted:
            return super().discover('.', pattern, top_level_dir)
        suite = self.suiteClass()
        for name in wanted:
            file, _, rest = name.partition('::')
            if os.path.isdir(file):
                suite.addTests(unittest.TestLoader().discover(file, pattern, file))
                continue
            folder, module = module_of(file)
            if folder not in sys.path:
                sys.path.insert(0, folder)
            suite.addTests(self.loadTestsFromName('.'.join([module] + (rest.split('::') if rest else []))))
        return suite


class Runner(unittest.TextTestRunner):
    resultclass = Result

    def run(self, test):
        result = super().run(test)
        if not result.testsRun and not result.errors and not result.failures:
            tell(type='notice', code='no_tests', text='')
        tell(type='finish', **counts)
        return result


tell(type='run', cwd=CWD)
unittest.main(module=None, argv=['python3 -m unittest'], testRunner=Runner, testLoader=Loader())
`;

    return { pytest: SHARED + PYTEST, unittest: SHARED + UNITTEST };
});
