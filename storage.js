// Where session detail files go: the company's S3-compatible bucket (AWS S3, Cloudflare R2, MinIO)
// or, if none is set up, the server's own disk. Files are read only through links that expire.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

// s3: { endpoint, region, bucket, accessKeyId, secretAccessKey } (endpoint is empty for AWS)
function s3Storage(s3) {
  const client = new S3Client({
    region: s3.region || 'auto',
    credentials: { accessKeyId: s3.accessKeyId, secretAccessKey: s3.secretAccessKey },
    ...(s3.endpoint && { endpoint: s3.endpoint, forcePathStyle: true }),
  });
  return {
    async put(key, filePath) {
      await client.send(new PutObjectCommand({ Bucket: s3.bucket, Key: key, Body: fs.readFileSync(filePath), ContentType: 'text/plain; charset=utf-8' }));
    },
    url(key, expiresIn) {
      return getSignedUrl(client, new GetObjectCommand({ Bucket: s3.bucket, Key: key }), { expiresIn });
    },
  };
}

// Files are copied under dir; links are signed with signingKey and served by the server itself.
function diskStorage(dir, signingKey) {
  const sign = (key, expires) => crypto.createHmac('sha256', signingKey).update(`${key}|${expires}`).digest('hex');
  return {
    async put(key, filePath) {
      const target = path.join(dir, key);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(filePath, target);
    },
    async url(key, expiresIn) {
      const expires = Date.now() + expiresIn * 1000;
      return `/api/detail-file?${new URLSearchParams({ key, expires, sig: sign(key, expires) })}`;
    },
    // Returns the file path if the link is valid and not expired.
    resolve({ key, expires, sig }) {
      if (!key || !sig || Number(expires) < Date.now()) return null;
      const expected = sign(key, expires);
      if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
      const file = path.join(dir, key);
      return file.startsWith(dir + path.sep) ? file : null;
    },
  };
}

module.exports = { s3Storage, diskStorage };
