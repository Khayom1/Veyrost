import importlib.util
import pathlib
import unittest
from copy import deepcopy

path = pathlib.Path(__file__).resolve().parents[1] / 'scripts/account-recovery-metadata.py'
spec = importlib.util.spec_from_file_location('recovery_metadata', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def fixture():
    return {'server_version_num': '170012',
            'roles': [{'rolname': 'supabase_admin', 'rolsuper': True, 'rolinherit': True,
                       'rolcreatedb': True, 'rolcreaterole': True, 'rolreplication': True,
                       'rolbypassrls': True, 'rolcanlogin': True, 'rolconnlimit': -1},
                      {'rolname': 'authenticated', 'rolsuper': False, 'rolinherit': True,
                       'rolcreatedb': False, 'rolcreaterole': False, 'rolreplication': False,
                       'rolbypassrls': False, 'rolcanlogin': False, 'rolconnlimit': -1}],
            'extensions': [{'extname': name, 'extversion': version, 'schema': 'vault' if name == 'supabase_vault' else 'extensions',
                            'owner': 'supabase_admin'} for name, version in module.EXTENSIONS.items()],
            'memberships': [], 'schema_owners': [{'schema': 'auth', 'owner': 'supabase_admin'}],
            'event_triggers': [], 'schema_grants': [], 'functions': [], 'function_grants': [], 'default_grants': []}


class MetadataTests(unittest.TestCase):
    def test_roles_cannot_inject_sql_or_duplicate_identity(self):
        for name in ('x; CREATE ROLE attacker SUPERUSER', 'x"', 'pg_monitor', 'supabase_admin'):
            data = fixture()
            data['roles'][1]['rolname'] = name
            with self.assertRaises(ValueError):
                module.validate(data)

    def test_missing_extensions_versions_and_roles_fail_closed(self):
        for field, value in [('server_version_num', '180000'), ('extensions', []), ('roles', [])]:
            data = fixture()
            data[field] = value
            with self.assertRaises(ValueError):
                module.validate(data)
        data = fixture()
        data['extensions'][0]['extversion'] = 'missing'
        with self.assertRaises(ValueError):
            module.validate(data)

    def test_restore_roles_lock_provider_logins_without_downgrading_authorization(self):
        data = fixture()
        data['roles'][1]['rolcanlogin'] = True
        sql = module.roles_sql(module.validate(data))
        self.assertIn('"authenticated" NOLOGIN NOSUPERUSER INHERIT', sql)
        self.assertNotIn('PASSWORD', sql)
        self.assertNotIn('CREATE ROLE "supabase_admin"', sql)

    def test_privilege_membership_and_owner_drift_block(self):
        expected = module.validate(fixture())
        for mutate in (lambda x: x['roles'][1].update(rolbypassrls=True),
                       lambda x: x['roles'][1].update(rolcanlogin=True),
                       lambda x: x['schema_owners'][0].update(owner='authenticated'),
                       lambda x: x['memberships'].append({'granted_role': 'supabase_admin', 'member': 'authenticated',
                                                        'admin_option': True, 'inherit_option': True, 'set_option': True})):
            actual = deepcopy(expected)
            mutate(actual)
            with self.assertRaises(ValueError):
                module.compare(expected, actual)

    def test_unexpected_superuser_and_missing_boolean_rejected(self):
        for attribute, value in [('rolsuper', True), ('rolinherit', 1)]:
            data = fixture()
            data['roles'][1][attribute] = value
            with self.assertRaises(ValueError):
                module.validate(data)

    def test_unexpected_locked_role_is_still_inventory_drift(self):
        expected = module.validate(fixture())
        actual = deepcopy(expected)
        actual['roles'].append({**actual['roles'][1], 'rolname': 'unexpected_locked_role'})
        with self.assertRaises(ValueError):
            module.compare(expected, module.validate(actual))


if __name__ == '__main__':
    unittest.main()
