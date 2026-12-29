package com.gyanwire.analytics.history;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVRecord;

import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.util.*;
import java.util.zip.ZipInputStream;

final class BhavCopy {
    enum Venue { NSE, BSE }
    record Bar(String instrument, String symbol, String series, String code, String isin, String company,
               double open, double high, double low, double close, long volume) {}
    private static final Set<String> EQUITY = Set.of("EQ","BE","BZ","SM","ST","SZ","BL","IL","IT","T","Z");
    private static final DateTimeFormatter LEGACY = new DateTimeFormatterBuilder().parseCaseInsensitive()
            .appendPattern("dd-MMM-uuuu").toFormatter(Locale.ENGLISH);

    static List<URI> locations(Venue venue, LocalDate date) {
        String stamp = date.format(DateTimeFormatter.BASIC_ISO_DATE);
        String file = "BhavCopy_" + venue + "_CM_0_0_0_" + stamp + "_F_0000";
        String nse = "https://nsearchives.nseindia.com/";
        String bse = "https://www.bseindia.com/download/BhavCopy/Equity/";
        String day = date.format(LEGACY).replace("-","").toUpperCase(Locale.ROOT);
        URI legacy = venue == Venue.NSE
                ? URI.create(nse+"content/historical/EQUITIES/"+date.getYear()+"/"+day.substring(2,5)+"/cm"+day+"bhav.csv.zip")
                : URI.create(bse+"EQ"+date.format(DateTimeFormatter.ofPattern("ddMMyy"))+"_CSV.ZIP");
        List<URI> paths = new ArrayList<>();
        if (!date.isBefore(LocalDate.of(2024,1,1))) {
            if (venue==Venue.NSE) paths.add(URI.create(nse+"content/cm/"+file+".csv.zip"));
            else {
                paths.add(URI.create(bse+file+".CSV"));
                paths.add(URI.create(bse+file+".CSV.zip"));
            }
        }
        if (date.isBefore(LocalDate.of(2024,8,1))) paths.add(legacy);
        return paths;
    }

    static List<Bar> parse(Venue venue, LocalDate day, byte[] body) throws IOException {
        if (body.length>1 && body[0]=='P' && body[1]=='K') {
            try (var zip = new ZipInputStream(new ByteArrayInputStream(body))) {
                var entry = zip.getNextEntry();
                if (entry==null || !entry.getName().toLowerCase(Locale.ROOT).endsWith(".csv"))
                    throw new IOException("Expected one CSV");
                body = zip.readNBytes(32*1024*1024+1);
                if (body.length>32*1024*1024 || zip.getNextEntry()!=null) throw new IOException("Invalid archive size or entries");
            }
        }
        var format = CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true)
                .setAllowMissingColumnNames(true).setIgnoreHeaderCase(true).setTrim(true).build();
        Map<String,Bar> bars = new LinkedHashMap<>();
        try (var csv = format.parse(new StringReader(new String(body, StandardCharsets.UTF_8).replace("\uFEFF","")))) {
            for (var row : csv) {
                boolean modern = row.isMapped("TradDt");
                if (modern && row.isMapped("Src") && !venue.name().equals(field(row,"Src")))
                    throw new IOException("Wrong exchange " + field(row,"Src"));
                if (modern && row.isMapped("Sgmt") && !"CM".equals(field(row,"Sgmt")))
                    throw new IOException("Wrong market segment " + field(row,"Sgmt"));
                String date = field(row,"TradDt","TIMESTAMP");
                if (modern || venue==Venue.NSE || !date.isEmpty()) {
                    LocalDate observed = date.matches("\\d{4}-.*") ? LocalDate.parse(date) : LocalDate.parse(date, LEGACY);
                    if (!day.equals(observed)) throw new IOException("Wrong session "+date);
                }
                String type = field(row,"FinInstrmTp","SC_TYPE");
                if (!type.isEmpty() && !Set.of("STK","EQUITY","Q","EQ").contains(type)) continue;
                String series = field(row,"SctySrs","SERIES","SC_GROUP");
                String isin = field(row,"ISIN","ISIN_CODE");
                if (venue==Venue.NSE && !EQUITY.contains(series)) continue;
                if (!isin.isBlank() && !isin.startsWith("INE")) continue;
                String code = venue==Venue.BSE ? field(row,"FinInstrmId","SC_CODE") : "";
                String symbol = field(row,"TckrSymb","SYMBOL","SC_ID");
                if (symbol.isBlank()) symbol=code;
                if (symbol.isBlank() || venue==Venue.BSE && !code.matches("[0-9]+")) throw new IOException("Missing listing identifier");
                String key = venue==Venue.BSE ? "CODE:"+code : (isin.isBlank() ? "SYM:"+symbol : "ISIN:"+isin)+":"+series;
                long volume = Long.parseLong(field(row,"TtlTradgVol","TOTTRDQTY","NO_OF_SHRS"));
                if (volume==0) continue; // no executed trades, no candle
                double o=price(row,"OpnPric","OPEN"), h=price(row,"HghPric","HIGH");
                double l=price(row,"LwPric","LOW"), c=price(row,"ClsPric","CLOSE");
                if (volume<0 || l>Math.min(o,c) || h<Math.max(o,c)) throw new IOException("Invalid OHLCV "+symbol);
                Bar bar = new Bar(key,symbol,series,code,isin,field(row,"FinInstrmNm","SC_NAME"),o,h,l,c,volume);
                if (bars.putIfAbsent(key,bar)!=null) throw new IOException("Duplicate listing "+key);
            }
        }
        if (bars.isEmpty()) throw new IOException("No equity bars");
        return List.copyOf(bars.values());
    }

    private static double price(CSVRecord row,String... names) throws IOException {
        double value=Double.parseDouble(field(row,names));
        if (!Double.isFinite(value) || value<=0) throw new IOException("Invalid price");
        return value;
    }

    private static String field(CSVRecord row,String... names) {
        for (String name:names) if (row.isSet(name)) return row.get(name).trim().toUpperCase(Locale.ROOT);
        return "";
    }
}
