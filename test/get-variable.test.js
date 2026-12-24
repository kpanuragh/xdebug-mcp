import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { DebugSession } from '../dist/session/session.js';
import { registerInspectionTools } from '../dist/tools/inspection.js';

test('get_variable keeps nesting depth separate from the DBGp data limit', async (t) => {
  const connection = new EventEmitter();
  const requests = [];
  connection.sendCommand = (command, args) => {
    requests.push([command, args]);
    const text = { name: 'title', type: 'string', value: 'Hello world' };
    return args.n === '$title' ? text : { name: '$post', type: 'array', properties: [text] };
  };
  connection.parseProperty = (property) => property;
  const session = new DebugSession(connection);
  const server = new McpServer({ name: 'server', version: '1' });
  registerInspectionTools(server, { resolveSession: () => session });
  const client = new Client({ name: 'client', version: '1' });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(() => client.close());

  async function inspect(args) {
    const response = await client.callTool({ name: 'get_variable', arguments: args });
    return JSON.parse(response.content[0].text).variable;
  }

  assert.equal((await inspect({ name: '$title' })).value, 'Hello world');
  assert.deepEqual(requests[0], ['property_get', { n: '$title', c: '0', d: '0' }]);
  assert.equal((await inspect({ name: '$post', max_depth: 0 })).children, undefined);
  const post = await inspect({ name: '$post', max_depth: 1 });
  assert.equal(post.children[0].value, 'Hello world');
  assert.equal(requests[2][1].m, undefined);
});
