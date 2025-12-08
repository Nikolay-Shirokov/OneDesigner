import * as vscode from 'vscode';

/**
 * File System Watcher Service
 * Monitors configuration files for changes and triggers metadata updates
 */
export class FileSystemWatcherService {
  private watchers: vscode.FileSystemWatcher[] = [];
  private fileChangedHandlers: ((uri: vscode.Uri) => void)[] = [];
  private fileCreatedHandlers: ((uri: vscode.Uri) => void)[] = [];
  private fileDeletedHandlers: ((uri: vscode.Uri) => void)[] = [];

  /**
   * Watch files matching the given pattern
   */
  watch(pattern: string): void {
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);

    watcher.onDidChange((uri) => {
      this.notifyFileChanged(uri);
    });

    watcher.onDidCreate((uri) => {
      this.notifyFileCreated(uri);
    });

    watcher.onDidDelete((uri) => {
      this.notifyFileDeleted(uri);
    });

    this.watchers.push(watcher);
  }

  /**
   * Register a handler for file change events
   */
  onFileChanged(handler: (uri: vscode.Uri) => void): vscode.Disposable {
    this.fileChangedHandlers.push(handler);

    return new vscode.Disposable(() => {
      const index = this.fileChangedHandlers.indexOf(handler);
      if (index > -1) {
        this.fileChangedHandlers.splice(index, 1);
      }
    });
  }

  /**
   * Register a handler for file creation events
   */
  onFileCreated(handler: (uri: vscode.Uri) => void): vscode.Disposable {
    this.fileCreatedHandlers.push(handler);

    return new vscode.Disposable(() => {
      const index = this.fileCreatedHandlers.indexOf(handler);
      if (index > -1) {
        this.fileCreatedHandlers.splice(index, 1);
      }
    });
  }

  /**
   * Register a handler for file deletion events
   */
  onFileDeleted(handler: (uri: vscode.Uri) => void): vscode.Disposable {
    this.fileDeletedHandlers.push(handler);

    return new vscode.Disposable(() => {
      const index = this.fileDeletedHandlers.indexOf(handler);
      if (index > -1) {
        this.fileDeletedHandlers.splice(index, 1);
      }
    });
  }

  /**
   * Dispose all watchers and clean up resources
   */
  dispose(): void {
    for (const watcher of this.watchers) {
      watcher.dispose();
    }
    this.watchers = [];
    this.fileChangedHandlers = [];
    this.fileCreatedHandlers = [];
    this.fileDeletedHandlers = [];
  }

  /**
   * Notify all registered handlers about a file change
   */
  private notifyFileChanged(uri: vscode.Uri): void {
    for (const handler of this.fileChangedHandlers) {
      handler(uri);
    }
  }

  /**
   * Notify all registered handlers about a file creation
   */
  private notifyFileCreated(uri: vscode.Uri): void {
    for (const handler of this.fileCreatedHandlers) {
      handler(uri);
    }
  }

  /**
   * Notify all registered handlers about a file deletion
   */
  private notifyFileDeleted(uri: vscode.Uri): void {
    for (const handler of this.fileDeletedHandlers) {
      handler(uri);
    }
  }
}
