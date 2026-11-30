CREATE TABLE public.vehicle_gps_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  file_name text NOT NULL,
  source text NOT NULL CHECK (source IN ('csv', 'gpx')),
  started_at timestamp with time zone NOT NULL,
  ended_at timestamp with time zone NOT NULL,
  point_count integer NOT NULL CHECK (point_count BETWEEN 2 AND 10000),
  distance_km numeric(12,3) NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  ignored_segments integer NOT NULL DEFAULT 0 CHECK (ignored_segments >= 0),
  mileage_added integer NOT NULL DEFAULT 0 CHECK (mileage_added >= 0),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, content_hash)
);
GRANT SELECT ON public.vehicle_gps_imports TO authenticated;
GRANT ALL ON public.vehicle_gps_imports TO service_role;
ALTER TABLE public.vehicle_gps_imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins can view GPS imports"
ON public.vehicle_gps_imports FOR SELECT TO authenticated
USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE public.vehicle_gps_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES public.vehicle_gps_imports(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  recorded_at timestamp with time zone NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vehicle_gps_points TO authenticated;
GRANT ALL ON public.vehicle_gps_points TO service_role;
ALTER TABLE public.vehicle_gps_points ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins can view GPS points"
ON public.vehicle_gps_points FOR SELECT TO authenticated
USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE INDEX vehicle_gps_points_vehicle_time_idx ON public.vehicle_gps_points(vehicle_id, recorded_at);
CREATE UNIQUE INDEX vehicle_gps_points_unique_position_idx ON public.vehicle_gps_points(vehicle_id, recorded_at, latitude, longitude);

CREATE OR REPLACE FUNCTION public.import_vehicle_gps_history(
  p_vehicle_id uuid,
  p_points jsonb,
  p_file_name text,
  p_source text,
  p_content_hash text,
  p_update_mileage boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_vehicle public.vehicles%ROWTYPE;
  v_point record;
  v_import_id uuid;
  v_previous_lat double precision;
  v_previous_lng double precision;
  v_previous_time timestamp with time zone;
  v_lat_delta double precision;
  v_lng_delta double precision;
  v_h double precision;
  v_segment_km double precision;
  v_seconds double precision;
  v_distance_km numeric := 0;
  v_ignored integer := 0;
  v_mileage_added integer := 0;
  v_started_at timestamp with time zone;
  v_ended_at timestamp with time zone;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_points IS NULL OR jsonb_typeof(p_points) <> 'array' OR jsonb_array_length(p_points) NOT BETWEEN 2 AND 10000 THEN
    RAISE EXCEPTION 'invalid_gps_points' USING ERRCODE = '22023';
  END IF;
  IF p_source NOT IN ('csv', 'gpx') OR p_content_hash IS NULL OR p_content_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_gps_import' USING ERRCODE = '22023';
  END IF;
  IF p_file_name IS NULL OR length(trim(p_file_name)) = 0 OR length(p_file_name) > 255 THEN
    RAISE EXCEPTION 'invalid_gps_file_name' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_vehicle FROM public.vehicles WHERE id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND OR (v_vehicle.user_id <> v_uid AND NOT public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'vehicle_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vehicle_gps_imports WHERE vehicle_id = p_vehicle_id AND content_hash = p_content_hash) THEN
    RAISE EXCEPTION 'gps_import_duplicate' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_points) AS candidate(value)
    JOIN public.vehicle_gps_points existing
      ON existing.vehicle_id = p_vehicle_id
     AND existing.recorded_at = (candidate.value->>'recorded_at')::timestamp with time zone
     AND existing.latitude = (candidate.value->>'latitude')::double precision
     AND existing.longitude = (candidate.value->>'longitude')::double precision
    LIMIT 1
  ) THEN
    RAISE EXCEPTION 'gps_points_already_imported' USING ERRCODE = '23505';
  END IF;

  FOR v_point IN
    SELECT
      (value->>'latitude')::double precision AS latitude,
      (value->>'longitude')::double precision AS longitude,
      (value->>'recorded_at')::timestamp with time zone AS recorded_at
    FROM jsonb_array_elements(p_points)
    ORDER BY (value->>'recorded_at')::timestamp with time zone
  LOOP
    IF v_point.latitude NOT BETWEEN -90 AND 90 OR v_point.longitude NOT BETWEEN -180 AND 180 OR v_point.recorded_at IS NULL THEN
      RAISE EXCEPTION 'invalid_gps_point' USING ERRCODE = '22023';
    END IF;

    v_started_at := least(coalesce(v_started_at, v_point.recorded_at), v_point.recorded_at);
    v_ended_at := greatest(coalesce(v_ended_at, v_point.recorded_at), v_point.recorded_at);

    IF v_previous_time IS NOT NULL THEN
      v_lat_delta := radians(v_point.latitude - v_previous_lat);
      v_lng_delta := radians(v_point.longitude - v_previous_lng);
      v_h := sin(v_lat_delta / 2) ^ 2
        + cos(radians(v_previous_lat)) * cos(radians(v_point.latitude)) * sin(v_lng_delta / 2) ^ 2;
      v_segment_km := 6371 * 2 * asin(sqrt(least(1, v_h)));
      v_seconds := extract(epoch FROM (v_point.recorded_at - v_previous_time));
      IF v_segment_km > 0.1 AND (v_seconds <= 0 OR v_segment_km / (v_seconds / 3600) > 250) THEN
        v_ignored := v_ignored + 1;
      ELSE
        v_distance_km := v_distance_km + v_segment_km;
      END IF;
    END IF;

    v_previous_lat := v_point.latitude;
    v_previous_lng := v_point.longitude;
    v_previous_time := v_point.recorded_at;
  END LOOP;

  IF p_update_mileage THEN
    v_mileage_added := round(v_distance_km)::integer;
  END IF;

  INSERT INTO public.vehicle_gps_imports (
    vehicle_id, user_id, file_name, source, started_at, ended_at, point_count,
    distance_km, ignored_segments, mileage_added, content_hash
  ) VALUES (
    p_vehicle_id, v_vehicle.user_id, trim(p_file_name), p_source, v_started_at, v_ended_at,
    jsonb_array_length(p_points), round(v_distance_km, 3), v_ignored, v_mileage_added, p_content_hash
  ) RETURNING id INTO v_import_id;

  INSERT INTO public.vehicle_gps_points (import_id, vehicle_id, user_id, recorded_at, latitude, longitude)
  SELECT v_import_id, p_vehicle_id, v_vehicle.user_id,
    (value->>'recorded_at')::timestamp with time zone,
    (value->>'latitude')::double precision,
    (value->>'longitude')::double precision
  FROM jsonb_array_elements(p_points);

  IF v_mileage_added > 0 THEN
    UPDATE public.vehicles
    SET mileage = mileage + v_mileage_added, updated_at = now()
    WHERE id = p_vehicle_id;
  END IF;

  RETURN jsonb_build_object(
    'status', 'imported',
    'import_id', v_import_id,
    'distance_km', round(v_distance_km, 3),
    'ignored_segments', v_ignored,
    'mileage_added', v_mileage_added,
    'new_mileage', v_vehicle.mileage + v_mileage_added,
    'next_oil_change', v_vehicle.next_oil_change,
    'oil_km_remaining', CASE WHEN v_vehicle.next_oil_change IS NULL THEN NULL ELSE v_vehicle.next_oil_change - v_vehicle.mileage - v_mileage_added END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.import_vehicle_gps_history(uuid, jsonb, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_vehicle_gps_history(uuid, jsonb, text, text, text, boolean) TO authenticated;