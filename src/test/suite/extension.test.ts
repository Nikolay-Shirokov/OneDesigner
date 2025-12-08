import * as assert from 'assert';
import * as vscode from 'vscode';
import { suite, test } from 'mocha';

suite('Extension Test Suite', () => {
  vscode.window.showInformationMessage('Start all tests.');

  test('Extension should be present', () => {
    assert.ok(vscode.extensions.getExtension('nikolay-shirokov.onedesigner'));
  });

  test('Extension should activate', async () => {
    const ext = vscode.extensions.getExtension('nikolay-shirokov.onedesigner');
    await ext?.activate();
    assert.ok(ext?.isActive);
  });
});
