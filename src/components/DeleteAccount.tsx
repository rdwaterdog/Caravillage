import { useState } from 'react';
import { Button } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { Alert } from '@/lib/dialog';

/** "Delete my account": required in the app by Apple and Google. */
export function DeleteAccountButton() {
  const { backend, data, me, isKid, refresh } = useData();
  const [busy, setBusy] = useState(false);
  if (!data) return null;

  const myFamilyAdults = me ? data.adults.filter((a) => a.family_id === me.family_id).length : 0;
  const lastInFamily = !!me && myFamilyAdults <= 1;
  const lastInGroup = lastInFamily && data.families.length <= 1;

  const message =
    backend.mode === 'demo'
      ? 'In the demo this just resets the made-up data. In the real app it deletes your sign-in and your data for good.'
      : isKid
        ? 'This phone will be signed out and its alerts deleted. Your parent can set up a phone again later.'
        : [
            'This deletes your sign-in and removes you from every ride. It can’t be undone.',
            lastInGroup
              ? `You’re the last person in ${data.group.name}, so the whole group and all its rides will be deleted too.`
              : lastInFamily
                ? 'You’re the last parent in your family, so your family, your kids and their phones will be deleted too.'
                : 'The other parent in your family keeps your family’s kids and rides.',
          ].join('\n\n');

  const run = async () => {
    setBusy(true);
    try {
      await backend.deleteAccount();
      await refresh();
      Alert.alert('Account deleted', backend.mode === 'demo' ? 'The demo is back to the start.' : 'Your account and data are gone. Thanks for trying Caravillage.');
    } catch (e) {
      Alert.alert('Could not delete', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      kind="danger"
      label={isKid ? 'Remove this phone' : 'Delete my account'}
      busy={busy}
      onPress={() =>
        Alert.alert(isKid ? 'Remove this phone?' : 'Delete your account?', message, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: run },
        ])
      }
    />
  );
}
