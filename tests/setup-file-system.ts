jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn().mockResolvedValue({ isConnected: true, isInternetReachable: true }),
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-file-system', () => {
  const files = new Map<string, string>();
  class Directory {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) {
      this.uri = parts.map((part) => typeof part === 'string' ? part : part.uri).join('/');
    }
    create() {}
  }
  class File {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) {
      this.uri = parts.map((part) => typeof part === 'string' ? part : part.uri).join('/');
    }
    get exists() { return files.has(this.uri); }
    write(value: string) { files.set(this.uri, value); }
    text() { return files.has(this.uri) ? Promise.resolve(files.get(this.uri)!) : Promise.reject(new Error('File missing')); }
    delete() { files.delete(this.uri); }
  }
  return { Directory, File, Paths: { document: { uri: 'mock://document' } }, __files: files };
});
