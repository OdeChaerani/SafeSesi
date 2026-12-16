UPDATE public.users
SET password_hash = '$argon2id$v=19$m=65536,t=3,p=4$NizDYlQ2wPLLLwQqQzXorw$MH6Zlm0XEQkgLV/rPrHJV7ZtedftBXm+jVqopBIP6eI'
WHERE email = 'mahasiswa.uji@safesesi.local' AND deleted_at IS NULL;