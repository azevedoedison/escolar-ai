import { useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';
import { listDevices, revokeDevice, type DeviceRow } from '../lib/pairing';
import { colors } from '../lib/theme';
import { Body, Button, Card, Screen, Title } from '../components/ui';

/** Aparelhos pareados da família, com botão para desconectar. */
export default function Devices() {
  const [rows, setRows] = useState<DeviceRow[]>([]);
  const load = useCallback(async () => setRows(await listDevices()), []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen>
      <Title>📱 Aparelhos conectados</Title>
      {rows.length === 0 ? <Body>Nenhum aparelho pareado.</Body> : null}
      {rows.map((d) => (
        <Card key={d.id}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{d.child_nickname} · {d.label ?? d.platform}{d.revoked_at ? ' (desconectado)' : ''}</Text>
          {d.revoked_at ? null : (
            <Button
              variant="secondary"
              title="Desconectar"
              onPress={async () => {
                await revokeDevice(d.id);
                await load();
              }}
            />
          )}
        </Card>
      ))}
    </Screen>
  );
}
