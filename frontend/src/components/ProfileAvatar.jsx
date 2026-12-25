import { useEffect, useState } from 'react';
import api from '../api/axios';

function getInitialLetter(name) {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
}

function toProtectedUploadPath(photoUrl) {
    if (typeof photoUrl !== 'string') return null;
    const val = photoUrl.trim();
    if (!val) return null;
    if (val.startsWith('/api/uploads/')) return val.slice('/api'.length); // '/uploads/...'
    if (val.startsWith('/uploads/')) return val;
    if (/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(val)) return `/uploads/${val}`;
    return null;
}

export default function ProfileAvatar({ photoUrl, name, className = 'std-avatar', style }) {
    const [imgState, setImgState] = useState({ src: null, key: '' });
    const [failedKey, setFailedKey] = useState('');

    const trimmedUrl = typeof photoUrl === 'string' ? photoUrl.trim() : '';
    const uploadPath = toProtectedUploadPath(trimmedUrl);
    const isExternalUrl = /^https?:\/\//i.test(trimmedUrl);

    useEffect(() => {
        if (!uploadPath) return undefined;

        let active = true;
        let objectUrl = null;

        api.get(uploadPath, { responseType: 'blob' })
            .then((res) => {
                if (!active || !res?.data) return;
                objectUrl = URL.createObjectURL(res.data);
                setImgState({ src: objectUrl, key: trimmedUrl });
            })
            .catch(() => {
                if (active) setFailedKey(trimmedUrl);
            });

        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [uploadPath, trimmedUrl]);

    const resolvedSrc = isExternalUrl
        ? (failedKey === trimmedUrl ? null : trimmedUrl)
        : (uploadPath && imgState.key === trimmedUrl && failedKey !== trimmedUrl ? imgState.src : null);

    if (resolvedSrc) {
        return (
            <div className={className} style={{ ...style, padding: 0, overflow: 'hidden' }}>
                <img
                    src={resolvedSrc}
                    alt={name || 'Profile'}
                    className="std-avatar-img"
                    onError={() => setFailedKey(trimmedUrl)}
                />
            </div>
        );
    }

    return (
        <div className={className} style={style}>
            {getInitialLetter(name)}
        </div>
    );
}
