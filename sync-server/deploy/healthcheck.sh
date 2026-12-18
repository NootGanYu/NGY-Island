#!/bin/bash
exec 3<>/dev/tcp/127.0.0.1/18091
printf 'GET /health HTTP/1.0\r\nHost: localhost\r\n\r\n' >&3
grep -q '200 OK' <&3
