"""FreeRADIUS exec helper. No credentials in arguments or logs."""
import http.client
import json
import os
import socket
import sys

class Local(http.client.HTTPConnection):
    def connect(self):
        self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
        self.sock.settimeout(4)
        self.sock.connect('/run/unifiedcard/radius.sock')

def main():
    env=os.environ
    kind=sys.argv[1]
    packet={"nas":env["UC_SOURCE"],"kind":kind}
    if kind=="Access":
        packet.update(code=env["USER_PASSWORD"],device=env["CALLING_STATION_ID"])
    elif kind=="Accounting":
        packet.update(kind=env["ACCT_STATUS_TYPE"],tag=env["CLASS"],
          input=env.get("ACCT_INPUT_OCTETS"),output=env.get("ACCT_OUTPUT_OCTETS"),
          inputHigh=env.get("ACCT_INPUT_GIGAWORDS","0"),outputHigh=env.get("ACCT_OUTPUT_GIGAWORDS","0"),
          seconds=env.get("ACCT_SESSION_TIME"))
    else:
        return 1
    conn=Local("localhost")
    conn.request("POST","/radius",json.dumps(packet))
    resp=conn.getresponse()
    if resp.status!=200:
        return 1
    reply=json.load(resp)
    if kind=="Access":
        print(", ".join(k+" := "+json.dumps(v) for k,v in reply.items()))
    return 0

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(1)
