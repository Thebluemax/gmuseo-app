import { createUploadRequest } from './upload-request';

type Bridge = { CapacitorWebXMLHttpRequest?: Record<string, unknown> };

describe('createUploadRequest', () => {
  const global = globalThis as unknown as Bridge;

  afterEach(() => delete global.CapacitorWebXMLHttpRequest);

  it('is a plain XHR on the web', () => {
    expect(Object.keys(createUploadRequest())).toEqual([]);
  });

  it('restores the four methods CapacitorHttp patched', () => {
    const originals = {
      open: () => {}, send: () => {}, setRequestHeader: () => {}, abort: () => {},
    };
    global.CapacitorWebXMLHttpRequest = originals;

    const xhr = createUploadRequest();

    expect(xhr.open as unknown).toBe(originals.open);
    expect(xhr.send as unknown).toBe(originals.send);
    expect(xhr.setRequestHeader as unknown).toBe(originals.setRequestHeader);
    expect(xhr.abort as unknown).toBe(originals.abort);
  });

  it('refuses to upload through a bridge missing one of them', () => {
    global.CapacitorWebXMLHttpRequest = { open: () => {} };

    expect(() => createUploadRequest()).toThrowError(/send/);
  });
});
