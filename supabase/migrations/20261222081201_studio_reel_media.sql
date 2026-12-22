update storage.buckets
set file_size_limit=26214400,
    allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','video/webm']
where id='hub-draft-images';
