import importlib.util
import sys
from pathlib import Path

module_path = Path(__file__).with_name('product_workspace.py')
spec = importlib.util.spec_from_file_location('product_workspace', module_path)
module = importlib.util.module_from_spec(spec)
assert spec and spec.loader
sys.modules[spec.name] = module
spec.loader.exec_module(module)

class Response:
    def __init__(self, data):
        self.data = data

class Table:
    def __init__(self, name, records):
        self.name = name
        self.records = records
        self.payload = None
    def select(self, *_args): return self
    def eq(self, *_args): return self
    def order(self, *_args, **_kwargs): return self
    def limit(self, *_args): return self
    def insert(self, payload): self.payload = payload; return self
    def update(self, payload): self.payload = payload; return self
    def upsert(self, payload, **_kwargs): self.payload = payload; return self
    def delete(self): return self
    def execute(self):
        if self.name == 'lumina_projects' and self.payload:
            record = {'id': 'project-1', **self.payload}
            return Response([record])
        if self.name == 'lumina_workspace_settings' and self.payload:
            return Response([self.payload])
        return Response(self.records.get(self.name, []))

class Client:
    def __init__(self):
        self.records = {
            'lumina_projects': [{'id': 'project-1', 'user_id': 'user-1', 'name': 'Araştırma'}],
            'sessions': [{'session_id': 'session-1'}],
            'lumina_project_artifacts': [],
            'lumina_project_sessions': [],
            'lumina_workspace_settings': [],
        }
    def table(self, name): return Table(name, self.records)

class SessionManager:
    def __init__(self): self.client = Client()
    def _client_for(self, token):
        assert token == 'token-1'
        return self.client

manager = module.ProjectManager(SessionManager())
payload = module.ProjectCreateRequest(name='  Araştırma  ', memory_mode='project')
assert payload.name == 'Araştırma'
created = manager.create_project(payload, 'user-1', 'token-1')
assert created['user_id'] == 'user-1'
assert created['memory_mode'] == 'project'
assert manager.get_project('project-1', 'user-1', 'token-1')['name'] == 'Araştırma'
settings = manager.update_settings(module.WorkspaceSettingsRequest(memory_enabled=False, sync_mode='local_first'), 'user-1', 'token-1')
assert settings['memory_enabled'] is False
assert settings['sync_mode'] == 'local_first'
assert module.ProjectManager._memory_to_dict({'id': 'mem-1', 'memory': 'Türkçe yanıt ister'})['id'] == 'mem-1'
try:
    module.ProjectCreateRequest(name='Test', memory_mode='untrusted')
    raise AssertionError('Invalid memory mode was accepted')
except Exception:
    pass
print('PRODUCT_WORKSPACE_UNIT=PASS')
