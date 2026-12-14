// A disposable WebRTC relay for the browser test. The listening socket
// and allocated sockets are loopback-only. Never forward to other hosts.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"github.com/pion/turn/v4"
	"io"
	"net"
	"os"
)

func main() {
	conn, err := net.ListenPacket("udp4", "127.0.0.1:0")
	if err != nil {
		panic(err)
	}
	defer conn.Close()
	password := make([]byte, 24)
	if _, err := rand.Read(password); err != nil {
		panic(err)
	}
	secret := hex.EncodeToString(password)
	const name = "regions"
	const realm = "localhost"
	key := turn.GenerateAuthKey(name, realm, secret)
	server, err := turn.NewServer(turn.ServerConfig{
		Realm:       realm,
		AuthHandler: func(user, zone string, _ net.Addr) ([]byte, bool) { return key, user == name && zone == realm },
		PacketConnConfigs: []turn.PacketConnConfig{{
			PacketConn:            conn,
			RelayAddressGenerator: &turn.RelayAddressGeneratorStatic{RelayAddress: net.IPv4(127, 0, 0, 1), Address: "127.0.0.1"},
			PermissionHandler:     func(_ net.Addr, ip net.IP) bool { return ip.IsLoopback() },
		}},
	})
	if err != nil {
		panic(err)
	}
	defer server.Close()
	// Private pipe to the test process. Close automatically on parent exit.
	fmt.Printf("%s %s\n", conn.LocalAddr(), secret)
	_, _ = io.Copy(io.Discard, os.Stdin)
}
