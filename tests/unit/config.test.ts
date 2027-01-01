import { describe, expect, it } from 'vitest';
import { readConfig } from '../../apps/server/src/config';

describe('server config', () => {
  it('stays on loopback by default', () => {
    expect(readConfig({})).toEqual({
      mode: 'development',
      host: '127.0.0.1',
      port: 8787,
      dataFile: 'data/holobiont.sqlite',
      guide: {
        repo: 'joeking6989/interconnected-civilisations',
        path: 'packages/scientist/guide/local-ecology.json',
        ref: 'main',
      },
    });
  });
  it.each(['0', '65536', '80a', '-1', '1.5', '', ' 80'])('refuses PORT "%s"', (PORT) => {
    expect(() => readConfig({ PORT })).toThrow(/PORT/);
  });
  it('refuses an unknown mode and a malformed host', () => {
    expect(() => readConfig({ APP_MODE: 'prod' })).toThrow(/APP_MODE/);
    expect(() => readConfig({ HOST: 'a b' })).toThrow(/HOST/);
    expect(() => readConfig({ GUIDE_REPO: 'https://example.com/x' })).toThrow(/GUIDE_REPO/);
    expect(() => readConfig({ GUIDE_PATH: '../../secrets' })).toThrow(/GUIDE_PATH/);
    expect(() => readConfig({ GUIDE_REF: 'a b' })).toThrow(/GUIDE_REF/);
    expect(() => readConfig({ DATA_FILE: ' ' })).toThrow(/DATA_FILE/);
  });
});
