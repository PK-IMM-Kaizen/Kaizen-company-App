-- Helper uji. Dibuat setelah fixture, dijalankan sebagai superuser lokal.
create schema t;
create table t.results (n serial, name text, expected text, actual text, ok boolean);

-- Jalankan satu query sebagai role + klaim JWT tertentu, lalu batalkan semua efeknya
-- (subtransaksi di-rollback, termasuk SET LOCAL ROLE dan set_config).
-- Hasil: nilai kolom pertama baris pertama sebagai text, atau 'ERR:<sqlstate>'.
create function t.as_role(p_role text, p_sub text, p_sql text) returns text language plpgsql as $$
declare
    res text;
begin
    begin
        perform set_config('request.jwt.claims',
            json_build_object('role', p_role, 'sub', p_sub)::text, true);
        execute format('set local role %I', p_role);
        execute p_sql into res;
        raise exception using errcode = 'P0001', message = '__rollback__';
    exception when others then
        if sqlerrm = '__rollback__' then
            return coalesce(res, '<null>');
        end if;
        return 'ERR:' || sqlstate;
    end;
end
$$;

create function t.chk(p_name text, p_actual text, p_expected text) returns void language sql as $$
    insert into t.results (name, expected, actual, ok) values (p_name, p_expected, p_actual, p_actual is not distinct from p_expected)
$$;

create function t.report() returns table (status text, name text, expected text, actual text) language sql as $$
    select case when ok then 'PASS' else 'FAIL' end, name, expected, actual from t.results order by n
$$;
