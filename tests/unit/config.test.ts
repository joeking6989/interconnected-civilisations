import { describe, expect, it } from 'vitest';
import { readConfig } from '../../apps/server/src/config';

describe('server config', () => {
  it('stays on loopback by default', () => {
    expect(readConfig({})).toEqual({
      mode: 'development',
      host: '127.0.0.1',
      port: 8787,
      dataFile: 'data/holobiont.sqlite',
    });
  });
  it.each(['0', '65536', '80a', '-1', '1.5', '', ' 80'])('refuses PORT "%s"', (PORT) => {
    expect(() => readConfig({ PORT })).toThrow(/PORT/);
  });
  it('refuses an unknown mode and a malformed host', () => {
    expect(() => readConfig({ APP_MODE: 'prod' })).toThrow(/APP_MODE/);
    expect(() => readConfig({ HOST: 'a b' })).toThrow(/HOST/);
    expect(() => readConfig({ DATA_FILE: ' ' })).toThrow(/DATA_FILE/);
  });
});
