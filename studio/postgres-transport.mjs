import {TLSSocket,checkServerIdentity} from 'node:tls';

// Node pg@8.23.1 exposes the established client socket at connection.stream.
// Inspect it on every checkout. pg_stat_ssl observes the proxy-to-Postgres hop
// on Neon, not the encrypted application-to-proxy connection.
export function requirePostgresTls(client,expectedServername){
 const ssl=client?.connectionParameters?.ssl;
 const host=expectedServername??ssl?.servername??client?.connectionParameters?.host;
 const socket=client?.connection?.stream;
 if(!ssl||ssl.rejectUnauthorized!==true||typeof host!=='string'||!host||host.length>253||
    !(socket instanceof TLSSocket)||socket.destroyed||socket.encrypted!==true||socket.authorized!==true||
    socket.authorizationError||!['TLSv1.2','TLSv1.3'].includes(socket.getProtocol()))throw Error('PostgreSQL TLS required');
 const certificate=socket.getPeerCertificate();
 const now=Date.now(),from=Date.parse(certificate.valid_from),until=Date.parse(certificate.valid_to);
 if(!Number.isFinite(from)||!Number.isFinite(until)||from>now||until<=now||
    checkServerIdentity(host,certificate)!==undefined)throw Error('PostgreSQL TLS required');
}
