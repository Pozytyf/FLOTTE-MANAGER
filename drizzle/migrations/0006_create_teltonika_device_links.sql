CREATE TABLE public.vehicle_gps_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL UNIQUE REFERENCES public.vehicles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'teltonika_fmb150' CHECK (provider = 'teltonika_fmb150'),
  imei text NOT NULL UNIQUE CHECK (imei ~ '^[0-9]{15}$'),
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamp with time zone,
  last_latitude double precision CHECK (last_latitude BETWEEN -90 AND 90),
  last_longitude double precision CHECK (last_longitude BETWEEN -180 AND 180),
  distance_remainder_km numeric(12,6) NOT NULL DEFAULT 0 CHECK (distance_remainder_km >= 0 AND distance_remainder_km < 1),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vehicle_gps_devices TO authenticated;
GRANT ALL ON public.vehicle_gps_devices TO service_role;
ALTER TABLE public.vehicle_gps_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins can view GPS devices"
ON public.vehicle_gps_devices FOR SELECT TO authenticated
USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'::public.app_role));
COMMENT ON COLUMN public.vehicle_gps_devices.distance_remainder_km IS 'Sub-kilometre distance carried into the next FMB150 batch to avoid rounding loss.';

ALTER TABLE public.vehicle_gps_imports DROP CONSTRAINT vehicle_gps_imports_source_check;
ALTER TABLE public.vehicle_gps_imports
  ADD CONSTRAINT vehicle_gps_imports_source_check CHECK (source IN ('csv', 'gpx', 'teltonika_fmb150'));
ALTER TABLE public.vehicle_gps_imports DROP CONSTRAINT vehicle_gps_imports_point_count_check;
ALTER TABLE public.vehicle_gps_imports
  ADD CONSTRAINT vehicle_gps_imports_point_count_check CHECK (point_count BETWEEN 1 AND 10000);