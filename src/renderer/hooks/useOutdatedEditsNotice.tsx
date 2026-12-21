import { useEffect } from 'react';
import { App, Button } from 'antd';

const KEY = 'outdated-edits';

/**
 * Tells the drummer, for as long as the Drum part on screen has an Outdated
 * Edited Drum part, that the Original Drum part plays in its place, and lets
 * them discard the edits.
 */
export function useOutdatedEditsNotice(
  outdated: boolean,
  discard: () => void,
): void {
  const { notification } = App.useApp();

  useEffect(() => {
    if (!outdated) {
      return undefined;
    }

    notification.warning({
      key: KEY,
      title: 'Your edits are outdated',
      description:
        "This Song's Chart or Kit has changed since you edited this Drum part, so the Original Drum part plays instead. Discard the edits to edit it again.",
      placement: 'bottomRight',
      duration: 0,
      actions: (
        <Button size="small" danger onClick={discard}>
          Discard edits
        </Button>
      ),
    });

    return () => notification.destroy(KEY);
  }, [outdated, discard, notification]);
}
