// A test mailbox. Accepts every email (port 2525) and every alert posted to
// http://mailbox:8025/alert, delivers none, and lists them at /. Staging only.
const net = require('node:net');
const http = require('node:http');

const received = [];
const keep = (item) => { received.push({ at: new Date().toISOString(), ...item }); if (received.length > 2000) received.shift(); };
const decode = (raw) => (/content-transfer-encoding: quoted-printable/i.test(raw)
  ? raw.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : raw);

net.createServer((socket) => {
  const say = (line) => socket.write(`${line}\r\n`);
  let text = ''; let inMail = false; let to = [];
  socket.on('error', () => {});
  say('220 mailbox');
  socket.on('data', (data) => {
    text += data.toString('latin1');
    for (;;) {
      if (inMail) {
        const end = text.indexOf('\r\n.\r\n');
        if (end < 0) return;
        const raw = decode(text.slice(0, end));
        keep({ kind: 'email', to, subject: /^subject: (.*)$/im.exec(raw)?.[1], text: raw });
        text = text.slice(end + 5); inMail = false; to = [];
        say('250 kept');
        continue;
      }
      const end = text.indexOf('\r\n');
      if (end < 0) return;
      const line = text.slice(0, end); text = text.slice(end + 2);
      const word = line.slice(0, 4).toUpperCase();
      if (word === 'EHLO') { say('250-mailbox'); say('250 AUTH PLAIN LOGIN'); }
      else if (word === 'AUTH') say('235 welcome');
      else if (word === 'RCPT') { to.push(/<(.*?)>/.exec(line)?.[1]); say('250 ok'); }
      else if (word === 'DATA') { inMail = true; say('354 go on'); }
      else if (word === 'QUIT') { say('221 bye'); socket.end(); }
      else say('250 ok');
    }
  });
}).listen(2525);

http.createServer(async (req, res) => {
  if (req.method === 'POST') {
    let body = ''; for await (const chunk of req) body += chunk;
    let data; try { data = JSON.parse(body); } catch { data = { text: body }; }
    keep({ kind: 'alert', ...data });
    return res.end('kept');
  }
  if (req.method === 'DELETE') { received.length = 0; return res.end('empty'); }
  res.setHeader('content-type', 'application/json');
  return res.end(JSON.stringify(received, null, 1));
}).listen(8025);
