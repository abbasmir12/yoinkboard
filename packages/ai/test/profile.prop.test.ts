// Provider profiles (ADR-016): URL rules, key handling, and the key never reaching a renderer.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PRESETS, aiConfigFromProfile, checkBaseUrl, defaultProfile, isLocalHost, keyFor, publicView, validateSave } from '../src/index.js';

const KEY = 'sk-or-v1-SENTINELKEY0123456789abcdef';

describe('AI provider profiles', () => {
  it('P1: base URLs: https anywhere, http only for this machine or private networks', () => {
    for (const ok of ['https://openrouter.ai/api/v1', 'https://api.openai.com/v1/', 'http://localhost:11434/v1', 'http://127.0.0.1:1234/v1', 'http://192.168.0.20:11434/v1', 'http://10.1.2.3/v1', 'http://172.20.0.5:8000/v1', 'http://[::1]:11434/v1']) {
      expect(checkBaseUrl(ok).ok, ok).toBe(true);
    }
    for (const bad of ['', 'openrouter.ai/api/v1', 'http://openrouter.ai/api/v1', 'http://8.8.8.8/v1', 'http://172.32.0.1/v1', 'file:///etc/passwd', 'javascript:alert(1)', 'ftp://x/v1', 'https://user:pass@x.com/v1', 'https://x.com/v1?key=1', 'https://x.com/v1#a']) {
      expect(checkBaseUrl(bad).ok, bad).toBe(false);
    }
    expect(checkBaseUrl('https://openrouter.ai/api/v1///')).toEqual({ ok: true, url: 'https://openrouter.ai/api/v1' });
    fc.assert(fc.property(fc.string(), (s) => void checkBaseUrl(s)));
    expect(isLocalHost('192.169.0.1')).toBe(false);
  });

  it('P2: a stored key is reused only for the same host; an explicit key always wins', () => {
    const host = fc.constantFrom('openrouter.ai', 'api.openai.com', 'localhost:11434', 'evil.example', '192.168.0.5:8000');
    fc.assert(
      fc.property(host, host, fc.option(fc.string({ maxLength: 20 }), { nil: undefined }), (a, b, typed) => {
        const scheme = (h: string) => (/^(localhost|192\.)/.test(h) ? 'http' : 'https');
        const got = keyFor({ baseUrl: `${scheme(b)}://${b}/v1`, key: typed }, { baseUrl: `${scheme(a)}://${a}/v1`, key: KEY });
        if (typed !== undefined) expect(got).toBe(typed);
        else expect(got).toBe(a === b ? KEY : '');
      }),
    );
  });

  it('P3: the public view (sent to the renderer and logged) never contains the key', () => {
    fc.assert(
      fc.property(fc.constantFrom('openrouter', 'ollama', 'custom') as fc.Arbitrary<'openrouter' | 'ollama' | 'custom'>, fc.string({ minLength: 8, maxLength: 60 }), (provider, key) => {
        const p = defaultProfile(provider);
        const profile = provider === 'custom' ? { ...p, baseUrl: 'https://api.example.com/v1', model: 'm' } : p;
        const view = publicView(profile, aiConfigFromProfile(profile, KEY + key), 'settings');
        const json = JSON.stringify(view);
        expect(json).not.toContain(KEY);
        expect(view.hasKey).toBe(true);
      }),
    );
  });

  it('P4: enabled needs a valid URL and model, and a key only where the provider needs one', () => {
    expect(aiConfigFromProfile(defaultProfile('openrouter'), '').enabled).toBe(false);
    expect(aiConfigFromProfile(defaultProfile('openrouter'), KEY).enabled).toBe(true);
    expect(aiConfigFromProfile(defaultProfile('ollama'), '').enabled).toBe(true);
    expect(aiConfigFromProfile({ provider: 'custom', baseUrl: 'http://8.8.8.8/v1', model: 'm', decisionModel: '' }, KEY).enabled).toBe(false);
    expect(aiConfigFromProfile({ ...defaultProfile('ollama'), decisionModel: 'qwen2.5:0.5b' }, '').decisionModel).toBe('qwen2.5:0.5b');
    expect(aiConfigFromProfile(defaultProfile('ollama'), '', ['x/y']).fallbackModels).toEqual([]); // fallbacks are OpenRouter-only
    expect(aiConfigFromProfile(defaultProfile('openrouter'), KEY, ['x/y']).fallbackModels).toEqual(['x/y']);
    expect(PRESETS.ollama.needsKey).toBe(false);
  });

  it('P5: the save request is strict and gives a readable error', () => {
    expect(validateSave({ provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'llava' })).toMatchObject({ ok: true, key: undefined });
    expect(validateSave({ provider: 'custom', baseUrl: 'https://x.com/v1', model: 'm', key: '  abc  ' })).toMatchObject({ ok: true, key: 'abc' });
    expect(validateSave({ provider: 'custom', baseUrl: 'https://x.com/v1', model: '' })).toMatchObject({ ok: false, error: 'Enter a model name.' });
    expect(validateSave({ provider: 'custom', baseUrl: 'https://x.com/v1', model: 'a b' }).ok).toBe(false);
    expect(validateSave({ provider: 'nope', baseUrl: 'https://x.com/v1', model: 'm' }).ok).toBe(false);
    expect(validateSave({ provider: 'custom', baseUrl: 'https://x.com/v1', model: 'm', extra: 1 }).ok).toBe(false);
    fc.assert(fc.property(fc.anything(), (x) => void validateSave(x)));
  });
});
