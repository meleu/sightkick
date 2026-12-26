import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Closes the Song. It goes back rather than on to the Library, so that in a
 * browser the Back button then leaves the app instead of opening the Song again.
 */
export function useReturnToLibrary(): () => void {
  const navigate = useNavigate();
  const { key } = useLocation();
  // Opened by its own address, so there is no Library to go back to.
  const isFirst = key === 'default';

  return useCallback(() => {
    if (isFirst) {
      navigate('/', { replace: true });
    } else {
      navigate(-1);
    }
  }, [navigate, isFirst]);
}
