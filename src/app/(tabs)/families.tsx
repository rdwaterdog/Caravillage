import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { Alert } from '@/lib/dialog';
import { Avatar, Button, Card, Chip, Field, Screen, T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { supabase } from '@/lib/supabase';
import { colors, familyColors } from '@/lib/theme';
import type { Family } from '@/lib/types';

function AddPerson({ family, onDone }: { family: Family; onDone: () => void }) {
  const { act } = useData();
  const [type, setType] = useState<'kid' | 'adult'>('kid');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await act((b) => (type === 'kid' ? b.addKid(family.id, name.trim()) : b.addAdult(family.id, name.trim(), phone.trim() || null)));
      onDone();
    } catch (e) {
      Alert.alert('Could not save', String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: colors.chipBg, paddingTop: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Kid" on={type === 'kid'} onPress={() => setType('kid')} />
        <Chip label="Adult / driver" on={type === 'adult'} onPress={() => setType('adult')} />
      </View>
      <Field placeholder="First and last name" value={name} onChangeText={setName} autoFocus />
      {type === 'adult' ? <Field placeholder="Mobile number (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} kind="secondary" label="Cancel" onPress={onDone} />
        <Button style={{ flex: 1 }} label="Add" onPress={save} busy={busy} disabled={!name.trim()} />
      </View>
    </View>
  );
}

export default function FamiliesScreen() {
  const { data, me, act, backend, setDemoMe, resetDemo } = useData();
  const [adding, setAdding] = useState<string | null>(null);
  const [newFam, setNewFam] = useState('');
  if (!data) return null;

  const confirmRemove = (type: 'kid' | 'adult', id: string, name: string) =>
    Alert.alert(`Remove ${name}?`, 'They will be taken off any rides.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => act((b) => b.removePerson(type, id)) },
    ]);

  const addFamily = async () => {
    if (!newFam.trim()) return;
    const color = familyColors[data.families.length % familyColors.length];
    await act((b) => b.addFamily(newFam.trim(), color));
    setNewFam('');
  };

  const invite = () =>
    Share.share({
      message: `Join our carpool "${data.group.name}" on Caravillage. Open the app and enter invite code ${data.group.invite_code}.`,
    });

  return (
    <Screen>
      <T w="heavy" size={26}>
        Families
      </T>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T w="heavy" size={16}>
            {data.group.name}
          </T>
          <T size={14} color={colors.muted}>
            Invite code <T w="heavy" color={colors.text}>{data.group.invite_code}</T>
          </T>
        </View>
        <Button kind="secondary" label="Invite" onPress={invite} icon={<Ionicons name="share-outline" size={18} color={colors.teal} />} />
      </Card>

      {data.families.map((f) => {
        const adults = data.adults.filter((a) => a.family_id === f.id);
        const kids = data.kids.filter((k) => k.family_id === f.id);
        return (
          <Card key={f.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: f.color }} />
              <T w="heavy" size={18} style={{ flex: 1 }}>
                {f.name} family
              </T>
              {me?.family_id === f.id ? (
                <T w="bold" size={12} color={colors.teal}>
                  YOU
                </T>
              ) : null}
            </View>
            {[...adults.map((a) => ({ ...a, type: 'adult' as const })), ...kids.map((k) => ({ ...k, type: 'kid' as const }))].map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityHint="Long press to remove"
                onLongPress={() => confirmRemove(p.type, p.id, p.name)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
              >
                <Avatar name={p.name} size={34} color={p.type === 'kid' ? f.color : '#64748B'} />
                <T w="bold" size={15} style={{ flex: 1 }}>
                  {p.name}
                </T>
                <T size={13} color={colors.muted}>
                  {p.type === 'kid' ? 'Rider' : 'Driver'}
                </T>
              </Pressable>
            ))}
            {adding === f.id ? (
              <AddPerson family={f} onDone={() => setAdding(null)} />
            ) : (
              <Button kind="ghost" label="Add kid or adult" onPress={() => setAdding(f.id)} style={{ alignSelf: 'flex-start' }} />
            )}
          </Card>
        );
      })}

      <Card>
        <T w="heavy" size={16}>
          Add a family
        </T>
        <Field placeholder="Family name, e.g. Johnson" value={newFam} onChangeText={setNewFam} />
        <Button label="Add family" onPress={addFamily} disabled={!newFam.trim()} />
        <T size={13} color={colors.muted}>
          Tip: it’s easier to send the invite code, so each family adds themselves.
        </T>
      </Card>

      {backend.mode === 'demo' && setDemoMe ? (
        <Card>
          <T w="heavy" size={16}>
            Demo: see the app as
          </T>
          <T size={13} color={colors.muted}>
            Switch parents to see how alerts and “My family” look for someone else.
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.adults.map((a) => (
              <Chip key={a.id} label={a.name} on={a.id === me?.id} onPress={() => setDemoMe(a.id)} />
            ))}
          </View>
          <Button
            kind="danger"
            label="Reset demo data"
            onPress={() =>
              Alert.alert('Reset demo?', 'Puts the made-up families and rides back to the start.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Reset', style: 'destructive', onPress: () => resetDemo?.() },
              ])
            }
          />
        </Card>
      ) : null}

      {backend.mode === 'live' ? <Button kind="secondary" label="Sign out" onPress={() => supabase?.auth.signOut()} /> : null}
    </Screen>
  );
}
