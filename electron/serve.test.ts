import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ORIGIN, corsFor, fileFor, typeFor } from './serve';

const root = resolve('/app/dist-desktop');

describe('fileFor', () => {
  it('serves the built files, index.html for the root', () => {
    expect(fileFor(root, '/')).toBe(join(root, 'index.html'));
    expect(fileFor(root, '/assets/index-1.js')).toBe(join(root, 'assets/index-1.js'));
    expect(fileFor(root, '/fonts/a%20b.woff2')).toBe(join(root, 'fonts/a b.woff2'));
  });
  it('never leaves the build folder', () => {
    expect(fileFor(root, '/../package.json')).toBeNull();
    expect(fileFor(root, '/assets/../../main.js')).toBeNull();
    expect(fileFor(root, '/%2e%2e/secret')).toBeNull();
    expect(fileFor(root, '/%E0%A4%A')).toBeNull();
    expect(fileFor(root, '/a%00b')).toBeNull();
  });
});

describe('typeFor', () => {
  it('names the types the page loads', () => {
    expect(typeFor('index.html')).toMatch(/^text\/html/);
    expect(typeFor('a.JS')).toMatch(/^text\/javascript/);
    expect(typeFor('f.woff2')).toBe('font/woff2');
    expect(typeFor('x.bin')).toBe('application/octet-stream');
  });
});

describe('corsFor', () => {
  it("answers a cloud service's CORS for the app's own page", () => {
    const out = corsFor(ORIGIN, { 'Content-Type': ['application/json'], 'access-control-allow-origin': ['https://x'] }, 'GET');
    expect(out?.headers['Access-Control-Allow-Origin']).toEqual([ORIGIN]);
    expect(out?.headers['access-control-allow-origin']).toBeUndefined();
    expect(out?.headers['Content-Type']).toEqual(['application/json']);
    expect(out?.statusLine).toBeUndefined();
    expect(corsFor(ORIGIN, {}, 'OPTIONS')?.statusLine).toMatch(/204/);
  });
  it('leaves calls from anywhere else alone', () => {
    expect(corsFor(undefined, {}, 'GET')).toBeNull();
    expect(corsFor('https://evil.example', {}, 'GET')).toBeNull();
  });
});
