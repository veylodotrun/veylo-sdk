"""Veylo API client for Python 3. No third-party dependencies."""
import hashlib
import hmac
import time
import http.client
import json
import os
import re
from urllib.parse import urlencode, urlsplit


class VeyloError(Exception):
    def __init__(self, status, message, meta):
        super().__init__(message)
        self.status, self.meta = status, meta


def _id(value):
    if not re.fullmatch(r"[a-f0-9]{24}", value):
        raise ValueError("Invalid Veylo ID.")
    return value


def _match(etag):
    if not re.fullmatch(r'"[a-f0-9-]+"', etag):
        raise ValueError("Use the current quoted ETag.")
    return {"If-Match": etag}


def _verify(res, path, raw, key):
    at = res.getheader("x-veylo-timestamp", "")
    version = res.getheader("x-veylo-signing-version", "")
    mac = res.getheader("x-veylo-signature", "")
    if (not re.fullmatch("[0-9]{10}", at) or abs(time.time() - int(at)) > 300
            or not re.fullmatch("[a-f0-9]{24}", version) or not re.fullmatch("sha256=[a-f0-9]{64}", mac)):
        return False
    body = "\n".join([at, version, path, ""]).encode() + raw
    return hmac.compare_digest(mac[7:], hmac.new(key.encode(), body, hashlib.sha256).hexdigest())


class Veylo:
    def __init__(self, api_key=None, base_url=None, timeout=45, signing_secret=None):
        if signing_secret is not None and len(signing_secret.encode()) < 32:
            raise ValueError('Expected at least 32 bytes.')
        self._signing = signing_secret
        self._key = api_key or os.getenv("VEYLO_API_KEY", "")
        if not re.fullmatch(r"vy_[a-f0-9]{64}", self._key):
            raise ValueError("Set VEYLO_API_KEY to a Veylo key.")
        u = urlsplit(base_url or os.getenv("VEYLO_BASE_URL", "http://127.0.0.1:5173"))
        if (not u.hostname or u.username is not None or u.path not in ("", "/") or u.query or u.fragment
                or not (u.scheme == "https" or u.scheme == "http" and u.hostname in ("127.0.0.1", "localhost", "::1"))):
            raise ValueError("Enter an HTTPS origin or a local server.")
        self._url, self.timeout = u, timeout

    def get(self, path, **params):
        if not re.fullmatch(r"/(?:v1/[a-z/-]+|run/[a-f0-9]{24}/(?:health|v1/[a-z/-]+)|built/[a-f0-9]{24}(?:/openapi\.json)?)", path):
            raise ValueError("Invalid Veylo route.")
        return self._request("GET", path, params=params)

    def _request(self, method, path, body=None, headers=None, params=None):
        params = params or {}
        query = urlencode({k: v for k, v in params.items() if v is not None})
        conn_type = http.client.HTTPSConnection if self._url.scheme == "https" else http.client.HTTPConnection
        conn = conn_type(self._url.hostname, self._url.port, timeout=self.timeout)
        try:
            path += ("?" + query if query else "")
            headers = dict(headers or {}, Authorization="Bearer " + self._key)
            if body is not None:
                headers["Content-Type"] = "application/json"
                body = json.dumps(body, ensure_ascii=False, allow_nan=False).encode()
            conn.request(method, path, body=body, headers=headers)
            res = conn.getresponse()
            meta = {"request_id": res.getheader("x-request-id")}
            for field, header in [("remaining", "x-ratelimit-remaining"), ("reset", "x-ratelimit-reset"),
                                  ("daily_remaining", "x-daily-remaining"), ("daily_reset", "x-daily-reset"),
                                  ("retry_after", "retry-after")]:
                x = res.getheader(header)
                meta[field] = int(x) if x and x.isdigit() else None
            raw = res.read()
            if res.status == 200 and self._signing and path.startswith(("/run/", "/built/")) and not path.split("?")[0].endswith("/openapi.json"):
                if not _verify(res, path, raw, self._signing):
                    raise VeyloError(200, "Missing, stale or invalid response signature.", meta)
                meta["verified"] = True
            try:
                data = None if res.status == 204 else json.loads(raw)
            except ValueError as exc:
                raise VeyloError(res.status, "Invalid response.", meta) from exc
            if not 200 <= res.status < 300:
                raise VeyloError(res.status, data.get("error", "Request failed."), meta)
            return data, meta
        finally:
            conn.close()

    def pages(self, path, max_pages=10, **params):
        creator = path == "/v1/creator"
        if not creator and path not in ("/v1/mainnet/blocks", "/v1/testnet/blocks", "/v1/mainnet/usdg/transfers"):
            raise ValueError("Choose a paginated operation.")
        seen = set()
        for _ in range(max_pages):
            data, meta = self.get(path, **params)
            yield data, meta
            cursor = data.get("next" if creator else "nextBefore")
            if not cursor:
                break
            if cursor in seen:
                raise ValueError("Repeated API cursor.")
            seen.add(cursor)
            params["cursor" if creator else "before"] = cursor

    def templates(self):
        return self._request("GET", "/v1/deployments/templates")

    def deployments(self):
        return self._request("GET", "/v1/deployments")

    def deployment(self, project):
        return self._request("GET", "/v1/deployments/" + _id(project))

    def preview(self, spec):
        return self._request("POST", "/v1/deployments/preview", spec)

    def deploy(self, spec):
        return self._request("POST", "/v1/deployments", spec)

    def replace_deployment(self, project, spec, etag):
        return self._request("PUT", "/v1/deployments/" + _id(project), spec, _match(etag))

    def release(self, project, action, etag):
        if action not in ("stop", "retry", "restart", "rollback"):
            raise ValueError("Invalid release action.")
        return self._request("POST", "/v1/deployments/" + _id(project) + "/" + action, headers=_match(etag))

    def delete_deployment(self, project, confirm, etag):
        headers = _match(etag)
        headers["X-Confirm-Delete"] = confirm
        return self._request("DELETE", "/v1/deployments/" + _id(project), headers=headers)

    def wait(self, project, attempts=20):
        if not 1 <= attempts <= 40:
            raise ValueError("Use 1–40 attempts.")
        for i in range(attempts):
            if i:
                time.sleep(3)
            data, meta = self.deployment(project)
            if not data["busy"]:
                return data, meta
        raise TimeoutError("Still busy. Check status before retrying.")

    def records(self, collection, limit=None, after=None):
        return self._request("GET", "/data/" + _id(collection), params=dict(limit=limit, after=after))

    def record(self, collection, item):
        return self._request("GET", "/data/" + _id(collection) + "/" + _id(item))

    def create_record(self, collection, data, key=None):
        return self._request("POST", "/data/" + _id(collection), data, {"Idempotency-Key": key} if key else {})

    def replace_record(self, collection, item, data, etag):
        return self._request("PUT", "/data/" + _id(collection) + "/" + _id(item), data, _match(etag))

    def patch_record(self, collection, item, data, etag):
        return self._request("PATCH", "/data/" + _id(collection) + "/" + _id(item), data, _match(etag))

    def delete_record(self, collection, item, etag):
        return self._request("DELETE", "/data/" + _id(collection) + "/" + _id(item), headers=_match(etag))

    def secrets(self):
        return self._request("GET", "/v1/secrets")

    def create_secret(self, name, kind, value, target=None):
        return self._request("POST", "/v1/secrets", dict(name=name, kind=kind, value=value, target=target))

    def rotate_secret(self, secret, version, value):
        return self._request("POST", "/v1/secrets/" + _id(secret) + "/rotate", dict(version=_id(version), value=value))

    def bind_secret(self, secret, version, target):
        return self._request("POST", "/v1/secrets/" + _id(secret) + "/bind", dict(version=_id(version), target=target))

    def remove_secret(self, secret, version, confirm):
        return self._request("POST", "/v1/secrets/" + _id(secret) + "/remove", dict(version=_id(version), confirm=confirm))

    def secret_value(self, secret):
        return self._request("POST", "/v1/secrets/" + _id(secret) + "/value")

