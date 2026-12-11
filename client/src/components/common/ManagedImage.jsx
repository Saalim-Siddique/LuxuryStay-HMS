import { useState } from 'react';
import { getImageUrl } from '../../utils/publicHelpers';

const ManagedImage = ({ src, alt = '', onError, ...props }) => {
  const imageUrl = getImageUrl(src);
  const [failedUrl, setFailedUrl] = useState('');

  if (!imageUrl || failedUrl === imageUrl) return null;

  return (
    <img
      {...props}
      src={imageUrl}
      alt={alt}
      onError={(event) => {
        setFailedUrl(imageUrl);
        onError?.(event);
      }}
    />
  );
};

export default ManagedImage;
