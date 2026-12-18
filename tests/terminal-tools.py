# SPDX-License-Identifier: Apache-2.0
"""Offline tests. No credentials, provider or external command needed."""
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
import io
import json
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

loader = SourceFileLoader('elai', 'distribution/live/overlay/usr/local/bin/elai')
elai = module_from_spec(spec_from_loader('elai', loader))
loader.exec_module(elai)


class TerminalTools(unittest.TestCase):
    def test_stream(self):
        raw = 'data: {"type":"start"}\n\ndata: {"type":"delta","text":"بغداد"}\n\ndata: {"type":"done"}\n'
        self.assertEqual(list(elai.stream(io.BytesIO(raw.encode()))), ['بغداد'])
        self.assertEqual(elai.clean('a\x1b\x9b\u202eb'), 'ab')

    def test_incomplete(self):
        for body in [[], [b'data: {"type":"error"}']]:
            with self.assertRaises(ValueError):
                list(elai.stream(body))

    def test_no_redirect(self):
        self.assertIsNone(elai.NoRedirect().redirect_request(None))

    def test_session(self):
        session = elai.Session()
        def response():
            data = io.BytesIO(b'data: {"type":"delta","text":"ok"}\n\ndata: {"type":"done"}\n')
            data.headers = Mock()
            data.headers.get_content_type.return_value = 'text/event-stream'
            return data
        session.client.open = Mock(side_effect=[
            io.BytesIO(b'{"conversation":{"id":"c1"}}'), response(), response()])
        self.assertEqual(session.ask('one'), 'ok')
        session.ask('two')
        first, second, third = [call.args[0] for call in session.client.open.call_args_list]
        self.assertEqual(first.full_url, 'https://elsai.space/api/conversations')
        self.assertEqual(second.full_url, 'https://elsai.space/api/chat')
        self.assertEqual(second.get_header('Origin'), elai.SITE)
        self.assertEqual(json.loads(third.data)['conversationId'], 'c1')
        self.assertNotEqual(json.loads(second.data)['requestId'], json.loads(third.data)['requestId'])

    def test_agent_rejects_commands(self):
        for bad in ['EL:tools; id', 'EL:project /etc', 'EL:codex', 'EL:system\nrun git']:
            session = Mock()
            session.ask.return_value = bad
            with patch.object(elai, 'inspect_local') as inspect:
                elai.agent_turn(session, 'help')
                inspect.assert_not_called()
            session.ask.assert_called_once()

    def test_refusal(self):
        session = Mock()
        session.ask.return_value = 'EL:project'
        with patch('builtins.input', return_value=''):
            elai.agent_turn(session, 'help')
        session.ask.assert_called_once()

    def test_bounded(self):
        session = Mock()
        session.ask.side_effect = ['EL:tools', 'EL:system', 'EL:project']
        with patch('builtins.input', return_value='y') as confirm:
            elai.agent_turn(session, 'help')
        self.assertEqual(confirm.call_count, 2)
        self.assertEqual(session.ask.call_count, 3)

    def test_argv(self):
        with patch('sys.argv', ['elai', 'git', 'status', 'a;$(id)']), \
                patch('shutil.which', return_value='/usr/bin/git'), \
                patch('os.execv', side_effect=SystemExit) as execute, self.assertRaises(SystemExit):
            elai.main()
        execute.assert_called_once_with('/usr/bin/git', ['/usr/bin/git', 'status', 'a;$(id)'])

    def test_missing(self):
        with patch('sys.argv', ['elai', 'doctor']), patch('shutil.which', return_value=None):
            self.assertEqual(elai.main(), 1)

    def test_image_contract(self):
        live = Path('distribution/live')
        packages = (live / 'package-list.txt').read_text().splitlines()
        for package in ['git', 'gh', 'tmux', 'openssh-client', 'python3', 'ripgrep']:
            self.assertIn(package, packages)
        for name in ['overlay/usr/local/bin/el-terminal-check', 'overlay/usr/local/bin/el-desktop-check', 'test-boot.sh']:
            self.assertIn('EL_TERMINAL_TOOLS_PASS', (live / name).read_text())


if __name__ == '__main__':
    unittest.main()
