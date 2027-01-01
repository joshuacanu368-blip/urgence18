package fr.urgence18.radio;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattServer;
import android.bluetooth.BluetoothGattServerCallback;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.content.Context;
import android.os.Build;
import android.os.ParcelUuid;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedList;
import java.util.UUID;

/**
 * Liaison Bluetooth : le téléphone se rend visible (Bluetooth basse consommation) et l'ordinateur (Chrome ou Edge)
 * s'y connecte. Les messages JSON sont découpés en morceaux : 1er octet = 1 s'il en reste, 0 pour le dernier.
 * Mêmes identifiants que v3/js/radiolink.js (BT).
 */
@SuppressWarnings("MissingPermission")
class Ble extends BluetoothGattServerCallback {
    static final UUID SERVICE = UUID.fromString("e5180001-7c2a-4f1b-9d3e-5a1b2c3d4e5f");
    static final UUID RX = UUID.fromString("e5180002-7c2a-4f1b-9d3e-5a1b2c3d4e5f"); // ordinateur -> téléphone
    static final UUID TX = UUID.fromString("e5180003-7c2a-4f1b-9d3e-5a1b2c3d4e5f"); // téléphone -> ordinateur (notifications)
    static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    final MainActivity a;
    BluetoothManager bm;
    BluetoothGattServer gs;
    BluetoothLeAdvertiser adv;
    BluetoothGattCharacteristic tx;
    BluetoothDevice dev;
    boolean subscribed = false, sending = false, running = false;
    int mtu = 23;
    final LinkedList<byte[]> q = new LinkedList<>();
    final ByteArrayOutputStream rx = new ByteArrayOutputStream(), prep = new ByteArrayOutputStream();

    Ble(MainActivity a) { this.a = a; bm = (BluetoothManager) a.getSystemService(Context.BLUETOOTH_SERVICE); }

    boolean enabled() { BluetoothAdapter ad = bm == null ? null : bm.getAdapter(); return ad != null && ad.isEnabled(); }

    void start() {
        if (running) { if (dev != null && subscribed) a.call("__u18bt", "state", "1"); return; }
        BluetoothAdapter ad = bm == null ? null : bm.getAdapter();
        if (ad == null || !ad.isMultipleAdvertisementSupported()) { a.call("__u18bt", "err", "Ce téléphone ne peut pas se rendre visible en Bluetooth"); return; }
        gs = bm.openGattServer(a, this);
        if (gs == null) { a.call("__u18bt", "err", "Bluetooth indisponible"); return; }
        running = true;
        BluetoothGattService s = new BluetoothGattService(SERVICE, BluetoothGattService.SERVICE_TYPE_PRIMARY);
        BluetoothGattCharacteristic r = new BluetoothGattCharacteristic(RX,
            BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE, BluetoothGattCharacteristic.PERMISSION_WRITE);
        tx = new BluetoothGattCharacteristic(TX, BluetoothGattCharacteristic.PROPERTY_NOTIFY | BluetoothGattCharacteristic.PROPERTY_READ, BluetoothGattCharacteristic.PERMISSION_READ);
        tx.addDescriptor(new BluetoothGattDescriptor(CCCD, BluetoothGattDescriptor.PERMISSION_READ | BluetoothGattDescriptor.PERMISSION_WRITE));
        s.addCharacteristic(r);
        s.addCharacteristic(tx);
        gs.addService(s); // la suite dans onServiceAdded
    }

    void advertise() {
        BluetoothAdapter ad = bm.getAdapter();
        adv = ad == null ? null : ad.getBluetoothLeAdvertiser();
        if (adv == null) { a.call("__u18bt", "err", "Bluetooth indisponible"); return; }
        AdvertiseSettings st = new AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH).setConnectable(true).setTimeout(0).build();
        AdvertiseData d = new AdvertiseData.Builder().addServiceUuid(new ParcelUuid(SERVICE)).setIncludeDeviceName(false).build();
        AdvertiseData sr = new AdvertiseData.Builder().setIncludeDeviceName(true).build();
        try { adv.startAdvertising(st, d, sr, advCb); } catch (Exception e) { try { adv.startAdvertising(st, d, advCb); } catch (Exception e2) { a.call("__u18bt", "err", "Bluetooth : " + e2.getMessage()); } }
    }

    final AdvertiseCallback advCb = new AdvertiseCallback() {
        @Override public void onStartFailure(int code) {
            if (code == ADVERTISE_FAILED_DATA_TOO_LARGE) { // nom du téléphone trop long : on se montre sans le nom
                AdvertiseSettings st = new AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).setConnectable(true).setTimeout(0).build();
                try { adv.startAdvertising(st, new AdvertiseData.Builder().addServiceUuid(new ParcelUuid(SERVICE)).build(), this); } catch (Exception e) { }
            } else if (code != ADVERTISE_FAILED_ALREADY_STARTED) a.call("__u18bt", "err", "Bluetooth : le téléphone ne peut pas se rendre visible (" + code + ")");
        }
    };

    void stop() {
        running = false; subscribed = false; dev = null;
        synchronized (q) { q.clear(); sending = false; }
        try { if (adv != null) adv.stopAdvertising(advCb); } catch (Exception e) { }
        try { if (gs != null) gs.close(); } catch (Exception e) { }
        gs = null;
    }

    void send(String json) {
        if (dev == null || !subscribed) return;
        byte[] b = json.getBytes(StandardCharsets.UTF_8);
        int size = Math.max(19, mtu - 4);
        synchronized (q) {
            for (int i = 0; i < b.length || i == 0; i += size) {
                int n = Math.min(size, b.length - i);
                byte[] c = new byte[n + 1];
                c[0] = (byte) (i + size < b.length ? 1 : 0);
                System.arraycopy(b, i, c, 1, n);
                q.add(c);
                if (b.length == 0) break;
            }
        }
        pump();
    }

    void pump() {
        byte[] c;
        synchronized (q) { if (sending || q.isEmpty() || dev == null || gs == null) return; c = q.poll(); sending = true; }
        boolean ok;
        try {
            if (Build.VERSION.SDK_INT >= 33) ok = gs.notifyCharacteristicChanged(dev, tx, false, c) == BluetoothGatt.GATT_SUCCESS;
            else { tx.setValue(c); ok = gs.notifyCharacteristicChanged(dev, tx, false); }
        } catch (Exception e) { ok = false; }
        if (!ok) { synchronized (q) { sending = false; q.addFirst(c); } a.wv.postDelayed(this::pump, 30); }
    }

    @Override public void onNotificationSent(BluetoothDevice d, int status) { synchronized (q) { sending = false; } pump(); }

    @Override public void onServiceAdded(int status, BluetoothGattService s) { if (status == BluetoothGatt.GATT_SUCCESS) advertise(); }

    @Override
    public void onConnectionStateChange(BluetoothDevice d, int status, int state) {
        if (state == BluetoothProfile.STATE_CONNECTED) { dev = d; mtu = 23; }
        else if (d.equals(dev)) {
            dev = null; subscribed = false;
            synchronized (q) { q.clear(); sending = false; }
            rx.reset(); prep.reset();
            a.call("__u18bt", "state", null);
        }
    }

    @Override public void onMtuChanged(BluetoothDevice d, int m) { mtu = m; }

    @Override
    public void onDescriptorWriteRequest(BluetoothDevice d, int id, BluetoothGattDescriptor desc, boolean prepared, boolean need, int off, byte[] v) {
        if (CCCD.equals(desc.getUuid())) {
            subscribed = v != null && v.length > 0 && (v[0] & 1) == 1;
            dev = d;
            a.call("__u18bt", "state", subscribed ? "1" : null);
        }
        if (need) gs.sendResponse(d, id, BluetoothGatt.GATT_SUCCESS, off, v);
    }

    @Override
    public void onDescriptorReadRequest(BluetoothDevice d, int id, int off, BluetoothGattDescriptor desc) {
        gs.sendResponse(d, id, BluetoothGatt.GATT_SUCCESS, 0, subscribed ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE);
    }

    @Override
    public void onCharacteristicReadRequest(BluetoothDevice d, int id, int off, BluetoothGattCharacteristic c) {
        gs.sendResponse(d, id, BluetoothGatt.GATT_SUCCESS, 0, new byte[0]);
    }

    @Override
    public void onCharacteristicWriteRequest(BluetoothDevice d, int id, BluetoothGattCharacteristic c, boolean prepared, boolean need, int off, byte[] v) {
        if (prepared) { synchronized (prep) { prep.write(v, 0, v.length); } }
        else chunk(v);
        if (need) gs.sendResponse(d, id, BluetoothGatt.GATT_SUCCESS, off, v);
    }

    @Override
    public void onExecuteWrite(BluetoothDevice d, int id, boolean execute) {
        byte[] v; synchronized (prep) { v = prep.toByteArray(); prep.reset(); }
        if (execute && v.length > 0) chunk(v);
        gs.sendResponse(d, id, BluetoothGatt.GATT_SUCCESS, 0, null);
    }

    void chunk(byte[] v) {
        if (v == null || v.length == 0) return;
        String done = null;
        synchronized (rx) {
            rx.write(v, 1, v.length - 1);
            if (v[0] == 0) { done = new String(rx.toByteArray(), StandardCharsets.UTF_8); rx.reset(); }
        }
        if (done != null) a.call("__u18bt", "msg", done);
    }
}
