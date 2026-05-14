require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');

const {
 S3Client,
 PutObjectCommand,
 GetObjectCommand,
 DeleteObjectCommand,
 ListObjectsV2Command
} = require('@aws-sdk/client-s3');

const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const app = express();
app.use(cors());
app.use(express.json());

const s3 = new S3Client({ region: process.env.AWS_REGION });
const BUCKET = process.env.S3_BUCKET;

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024;

// 1. Upload URL
app.post('/api/upload-url', async (req, res) => {
 const { filename, contentType, sizeBytes } = req.body;

 if (!ALLOWED.includes(contentType)) {
   return res.status(400).json({ error: 'Tipo no permitido' });
 }

 if (sizeBytes > MAX_SIZE) {
   return res.status(400).json({ error: 'Archivo muy grande' });
 }

 const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
 const key = `originales/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safe}`;

 const command = new PutObjectCommand({
   Bucket: BUCKET,
   Key: key,
   ContentType: contentType,
   ServerSideEncryption: 'AES256'
 });

 const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });

 res.json({ uploadUrl, key });
});

// 2. List images
app.get('/api/images', async (req, res) => {
 const data = await s3.send(new ListObjectsV2Command({
   Bucket: BUCKET,
   Prefix: 'originales/'
 }));

 const items = await Promise.all(
   (data.Contents || []).map(async obj => {
     const url = await getSignedUrl(
       s3,
       new GetObjectCommand({ Bucket: BUCKET, Key: obj.Key }),
       { expiresIn: 900 }
     );

     return {
       key: obj.Key,
       url
     };
   })
 );

 res.json(items);
});

// 3. Delete image
app.delete('/api/images/:key', async (req, res) => {

  const key = decodeURIComponent(req.params.key);

  await s3.send(new DeleteObjectCommand({
    Bucket: BUCKET,
    Key: key
  }));

  res.json({ deleted: true });

});

app.listen(process.env.PORT, () => {
 console.log(`Server running on ${process.env.PORT}`);
});
