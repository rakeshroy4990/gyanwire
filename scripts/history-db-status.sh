#!/usr/bin/env bash
# Inspect the configured application database, read-only, with no credentials printed.
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# Use the same source precedence as bootRun: root .env < shell < server .env.
cat > "$work/HistoryDbStatus.java" <<'JAVA'
import java.nio.file.*;
import java.sql.*;
import java.util.*;
public class HistoryDbStatus {
    static Map<String,String> dotenv(Path path) throws Exception {
        var values = new HashMap<String,String>();
        if (!Files.exists(path)) return values;
        for (String line : Files.readAllLines(path)) {
            line = line.trim();
            if (line.startsWith("#") || !line.contains("=")) continue;
            int idx = line.indexOf('=');
            String value = line.substring(idx+1).trim();
            if (value.length() >= 2 && (value.startsWith("\"") && value.endsWith("\"") || value.startsWith("'") && value.endsWith("'"))) {
                value = value.substring(1, value.length()-1);
            }
            values.put(line.substring(0,idx).trim(), value);
        }
        return values;
    }
    public static void main(String[] args) throws Exception {
        boolean cloud = "cloud".equals(System.getenv("GW_DB_STATUS_MODE"));
        boolean manifest = "manifest".equals(System.getenv("GW_DB_STATUS_MODE"));
        var env = new HashMap<String,String>(System.getenv());
        if (!cloud) {
            // start-all.sh imports the root .env before bootRun; server .env overrides it.
            env.putAll(dotenv(Path.of(".env")));
            env.putAll(dotenv(Path.of("gyanwire-server/.env")));
        }
        String url = env.get("SPRING_DATASOURCE_URL");
        if (url == null || !url.startsWith("jdbc:postgresql:")) throw new IllegalStateException("No configured PostgreSQL datasource");
        var props = new Properties();
        props.setProperty("user", env.getOrDefault("SPRING_DATASOURCE_USERNAME", "gyanwire"));
        props.setProperty("password", env.getOrDefault("SPRING_DATASOURCE_PASSWORD", "gyanwire"));
        String username = props.getProperty("user");
        if (!manifest && username.startsWith("postgres.") && username.substring(9).matches("[a-zA-Z0-9]+")) {
            System.out.println("Supabase project: " + username.substring(9));
        } else if (!manifest) {
            var host = java.net.URI.create(url.substring(5)).getHost();
            System.out.println("Database host: " + host);
        }
        props.setProperty("connectTimeout", "5");
        props.setProperty("socketTimeout", "15");
        props.setProperty("prepareThreshold", "0");
        try (var conn = DriverManager.getConnection(url, props)) {
            conn.setReadOnly(true);
            conn.setAutoCommit(false);
            try (var s = conn.createStatement()) {
                s.execute("SET TRANSACTION READ ONLY");
                s.setQueryTimeout(10);
                if ("pilot".equals(System.getenv("GW_DB_STATUS_MODE"))) {
                    var expected = Map.of("NSE", "87143fed8d1f0cfdc44fe97ddb7cc4d231dd5696ee14af0c7dbf75589e0a197f", "BSE", "74ea72b8550a45f77f92e59b9cb71d7c5ef626cf573936b30948c355f8e6f356");
                    var counts = Map.of("NSE",3112L,"BSE",4669L);
                    int verified=0;
                    try (var rs=s.executeQuery("SELECT venue,records,checksum FROM public.market_archive WHERE session_date=DATE '2026-12-23' AND state='PUBLISHED' ORDER BY venue")) {
                        while(rs.next()) {
                            String venue=rs.getString(1);
                            if(!Objects.equals(counts.get(venue),rs.getLong(2)) || !Objects.equals(expected.get(venue),rs.getString(3))) throw new IllegalStateException("Pilot record or checksum mismatch: "+venue);
                            verified++;
                            System.out.printf("PASS %s: %d published records, exact source checksum%n",venue,rs.getLong(2));
                        }
                    }
                    if(verified!=2) throw new IllegalStateException("Both pilot venues must be published");
                    System.out.println("PASS: 7,781 source-matched minimum records in production catalog");
                    return;
                }
                if (manifest) {
                    try (var rs = s.executeQuery("SELECT dataset_key,active_uri,bytes_size,sha256,data_origin FROM public.lake_datasets ORDER BY dataset_key")) {
                        while (rs.next()) System.out.printf("%s\t%s\t%d\t%s\t%s%n", rs.getString(1), rs.getString(2), rs.getLong(3), rs.getString(4), rs.getString(5));
                    }
                    return;
                }
                try (var rs = s.executeQuery("SELECT current_database(), current_schema(), round(pg_database_size(current_database())/1048576.0,2), to_regclass('public.gyanwire_flyway_schema_history'), to_regclass('public.market_listing')")) {
                    rs.next();
                    System.out.printf("Database: %s%nSchema: %s%nSize (MiB): %s%nFlyway history: %s%nMarket listing table: %s%n", rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getString(5));
                    if (rs.getString(4) == null) return;
                }
                try (var rs = s.executeQuery("SELECT version, description, success FROM public.gyanwire_flyway_schema_history ORDER BY installed_rank DESC LIMIT 5")) {
                    while (rs.next()) System.out.printf("V%s | %s | success=%s%n",rs.getString(1),rs.getString(2),rs.getBoolean(3));
                }
                try (var rs = s.executeQuery("SELECT to_regclass('public.lake_datasets') IS NOT NULL, to_regclass('public.market_archive') IS NOT NULL")) {
                    rs.next();
                    boolean hasLake = rs.getBoolean(1), hasArchive = rs.getBoolean(2);
                    if (hasLake) {
                        try (var data = conn.createStatement().executeQuery("SELECT dataset_key, CASE WHEN active_uri LIKE 'gs://%' THEN 'GCS' WHEN active_uri LIKE 'file:%' OR active_uri LIKE '/%' THEN 'local' ELSE 'relative/other' END, row_count, bytes_size FROM public.lake_datasets ORDER BY dataset_key")) {
                            System.out.println("Existing analytics datasets (storage class, rows, bytes):");
                            while (data.next()) System.out.printf("  %s | %s | %d | %d%n",data.getString(1),data.getString(2),data.getLong(3),data.getLong(4));
                        }
                    }
                    if (hasArchive) {
                        try (var coverage = conn.createStatement().executeQuery("SELECT v.venue, (SELECT count(*) FROM public.market_listing m WHERE m.venue=v.venue), count(a.session_date) FILTER (WHERE a.state='PUBLISHED'), coalesce(sum(a.records) FILTER (WHERE a.state='PUBLISHED'),0), min(a.session_date) FILTER (WHERE a.state='PUBLISHED'), max(a.session_date) FILTER (WHERE a.state='PUBLISHED') FROM (VALUES ('NSE'),('BSE')) v(venue) LEFT JOIN public.market_archive a ON a.venue=v.venue GROUP BY v.venue ORDER BY v.venue")) {
                            System.out.println("Exchange coverage (venue, listings, published sessions, rows, first, last):");
                            while (coverage.next()) System.out.printf("  %s | %d | %d | %d | %s | %s%n",coverage.getString(1),coverage.getLong(2),coverage.getLong(3),coverage.getLong(4),coverage.getString(5),coverage.getString(6));
                        }
                        try (var archives = conn.createStatement().executeQuery("SELECT state, count(*), coalesce(sum(records),0) FROM public.market_archive GROUP BY state ORDER BY state")) {
                            System.out.println("Exchange archival checkpoints (state, sessions, rows):");
                            while (archives.next()) System.out.printf("  %s | %d | %d%n",archives.getString(1),archives.getLong(2),archives.getLong(3));
                        }
                    }
                }
            } finally { conn.rollback(); }
        } catch (SQLException ex) {
            // Avoid echoing connection URLs or credentials from driver exception messages.
            System.err.println("Read-only database probe failed (SQLState=" + ex.getSQLState() + "). Check network or configured datasource.");
            System.exit(1);
        }
    }
}
JAVA
cache="${GRADLE_USER_HOME:-$HOME/.gradle}/caches/modules-2/files-2.1/org.postgresql/postgresql"
if [[ ! -d "$cache" ]]; then echo 'PostgreSQL JDBC driver is not cached. Build the local server first.' >&2; exit 1; fi
driver="$(find "$cache" -type f -name 'postgresql-*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' | head -n 1)"
[[ -n "$driver" ]] || { echo 'PostgreSQL JDBC driver not found.' >&2; exit 1; }
if [[ "${1:-}" == --pilot-check ]]; then
  GW_DB_STATUS_MODE=pilot java --class-path "$driver" "$work/HistoryDbStatus.java"
  exit
fi
if [[ "${1:-}" == --lake-manifest ]]; then
  GW_DB_STATUS_MODE=manifest java --class-path "$driver" "$work/HistoryDbStatus.java"
  exit
fi
if [[ "${1:-}" != --compare-cloud ]]; then
  java --class-path "$driver" "$work/HistoryDbStatus.java"
  exit
fi

# Resolve only the three datasource fields on the actual traffic-serving revision(s).
# Secret values are held in process memory and passed to the JDBC probe environment.
python3 - "$driver" "$work/HistoryDbStatus.java" <<'PYCOMPARE'
import json, os, re, subprocess, sys
java = ['java', '--class-path', sys.argv[1], sys.argv[2]]
project, region, service = 'gyanwire', 'asia-south1', 'gyanwire'
keys = ('SPRING_DATASOURCE_URL', 'SPRING_DATASOURCE_USERNAME', 'SPRING_DATASOURCE_PASSWORD')
def call(args):
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError('GCP read failed: ' + ' '.join(args[:4]) + ' (exit ' + str(result.returncode) + ')')
    return result.stdout

def probe(label, env):
    print('\n--- ' + label + ' ---', flush=True)
    result = subprocess.run(java, env=env, capture_output=True, text=True)
    print(result.stdout, end='')
    if result.returncode:
        print(result.stderr, end='')
        raise RuntimeError('Read-only JDBC probe failed for ' + label)
    endpoint = re.search(r'^(?:Supabase project|Database host): (.+)$', result.stdout, re.M)
    db = re.search(r'^Database: (.+)$', result.stdout, re.M)
    schema = re.search(r'^Schema: (.+)$', result.stdout, re.M)
    version = re.search(r'^V([^ ]+) \|.*success=true$', result.stdout, re.M)
    if not all((endpoint, db, schema, version)):
        raise RuntimeError('Missing database identity or successful migration in ' + label)
    return tuple(x.group(1) for x in (endpoint, db, schema, version))
try:
    local_env = dict(os.environ); local_env.pop('GW_DB_STATUS_MODE', None)
    local = probe('Local start-all.sh datasource', local_env)
    svc = json.loads(call(['gcloud','run','services','describe',service,'--project='+project,'--region='+region,'--format=json']))
    revisions = sorted({t.get('revisionName') for t in svc.get('status',{}).get('traffic',[]) if t.get('percent',0)>0 and t.get('revisionName')})
    if not revisions:
        raise RuntimeError('No traffic-serving Cloud Run revision found')
    matched = True
    for revision in revisions:
        config = json.loads(call(['gcloud','run','revisions','describe',revision,'--project='+project,'--region='+region,'--format=json']))
        containers = config.get('spec',{}).get('containers',[])
        candidates = [c for c in containers if any(e.get('name')==keys[0] for e in c.get('env',[]))]
        if len(candidates)!=1:
            raise RuntimeError('Cannot identify a unique application container for ' + revision)
        env = dict(os.environ); env['GW_DB_STATUS_MODE']='cloud'
        fields = {e['name']:e for e in candidates[0].get('env',[]) if e.get('name') in keys}
        for key in keys:
            item=fields.get(key)
            if item is None: raise RuntimeError('Missing ' + key + ' in ' + revision)
            if 'value' in item:
                env[key]=item['value']; continue
            ref=item.get('valueFrom',{}).get('secretKeyRef',{})
            name, version=ref.get('name'),ref.get('key')
            if not name or not version or not re.fullmatch(r'[A-Za-z0-9_-]+',name):
                raise RuntimeError('Unsupported secret reference for '+key+' in '+revision)
            env[key]=call(['gcloud','secrets','versions','access',version,'--secret='+name,'--project='+project]).rstrip('\n')
        remote = probe('Cloud Run configured datasource: '+revision,env)
        if remote != local: matched=False
    if not matched:
        print('\nMISMATCH: database project, name, schema or latest successful Flyway version differs. No changes made.')
        sys.exit(2)
    print('\nPASS: local configuration and all traffic-serving revisions resolve to the same project/database/schema and Flyway version.')
    print('Note: secret versions tagged latest are resolved as currently stored; an older running instance may have cached an earlier value.')
except (RuntimeError, ValueError, KeyError) as exc:
    print('\nComparison stopped: '+str(exc),file=sys.stderr)
    sys.exit(1)
PYCOMPARE
