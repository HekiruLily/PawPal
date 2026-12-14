package com.cpt202.appointment_system.Controllers;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

import javax.servlet.http.HttpSession;

import javax.servlet.http.HttpSession;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Models.Appointment;
import com.cpt202.appointment_system.Models.Groomer;
import com.cpt202.appointment_system.Models.Pet;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Repositories.AppointmentRepo;
import com.cpt202.appointment_system.Repositories.UserRepo;
import com.cpt202.appointment_system.Services.AppointmentService;
import com.cpt202.appointment_system.Services.GroomerService;
import com.cpt202.appointment_system.Services.PetService;

import org.springframework.web.servlet.mvc.support.RedirectAttributes;
import com.cpt202.appointment_system.Models.AppointmentForm;
import com.cpt202.appointment_system.Models.ServiceType;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Repositories.AppointmentRepo;
import com.cpt202.appointment_system.Repositories.GroomerRepo;
import com.cpt202.appointment_system.Repositories.PetRepo;
import com.cpt202.appointment_system.Repositories.ServiceTypeRepo;

import com.cpt202.appointment_system.Services.EmailService;

import java.sql.Timestamp;
import java.text.SimpleDateFormat;

import org.springframework.web.multipart.MultipartFile;


import com.cpt202.appointment_system.Services.UserService;

// @RestController

@Controller
@RequestMapping("/Appointment")
public class AppointmentController {
    @Autowired private com.cpt202.appointment_system.Services.BookingService booking;
    @Autowired private com.cpt202.appointment_system.Services.SessionService sessions;
    @PostMapping("/api/quote") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> quote(@RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.quote(sessions.customer(session), form), "OK");
    }
    @PostMapping("/api/slots") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> slots(@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate date,
            @RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.slots(sessions.customer(session), date, form), "OK");
    }
    @PostMapping("/api/availability") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> availability(@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate date,
            @RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.availability(sessions.customer(session), date, form), "OK");
    }
    @PostMapping("/api/appointments") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> create(@RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.create(sessions.customer(session), form), "Đã gửi yêu cầu.");
    }
    @GetMapping("/api/appointments") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> list(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size,
            @RequestParam(defaultValue = "all") String view, HttpSession session) {
        return Result.success(booking.list(sessions.customer(session), false, status, q, page, size, view), "OK");
    }
    @GetMapping("/api/appointments/{aid}") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> detail(@org.springframework.web.bind.annotation.PathVariable Integer aid, HttpSession session) {
        return Result.success(booking.detail(sessions.customer(session), aid), "OK");
    }
    @org.springframework.web.bind.annotation.PutMapping("/api/appointments/{aid}") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> edit(@org.springframework.web.bind.annotation.PathVariable Integer aid, @RequestBody com.cpt202.appointment_system.Models.BookingForm form, HttpSession session) {
        return Result.success(booking.edit(sessions.customer(session), aid, form), "OK");
    }
    @PostMapping("/api/appointments/{aid}/cancel") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> cancel(@org.springframework.web.bind.annotation.PathVariable Integer aid, @RequestParam Long version, HttpSession session) {
        return Result.success(booking.cancel(sessions.customer(session), aid, version), "OK");
    }


    /*
     * Manager Part
     * This is a part to fullfill all the functions of managers.
     */

    // WJT Manger Part
    @Autowired
    private AppointmentRepo appointmentRepo;

    @Autowired
    private UserRepo userRepo;

    @Autowired
    private PetRepo petRepo;

    @Autowired
    private ServiceTypeRepo servicetypeRepo;

    @Autowired
    private GroomerRepo groomerRepo;

    @Autowired

    private AppointmentService appointmentService;

    @Autowired
    private GroomerService groomerService;

    @Autowired
    private PetService petService;

    @Autowired
    private EmailService emailService;

    @GetMapping("/manager/appointmentList/search/customername")
    public List<Appointment> getAppointmentByName(@RequestParam String customerName) {
        return appointmentService.getAppointmentBy_CName(customerName);
    }

    @GetMapping("/manager/appointmentList/search/service")
    public List<Appointment> getAppointmentByService(@RequestParam String service) {
        return appointmentService.getAppointmentBy_Service(service);
    }

    @GetMapping("/manager/appointmentList/search/grommer")
    public List<Appointment> getAppointmentByGrommer(@RequestParam String groomerName) {
        return appointmentService.getAppointmentBy_GroomerName(groomerName);
    }

    // YYY PBI NO.1 - Manager can view all of appointments
    // @GetMapping("/manager/appointmentList")
    // public String getAllAppointment_M(Model model) {
    // // List<Appointment> appointmentList =
    // appointmentService.getAppointmentList_M();
    // // model.addAttribute("appointmentList", appointmentList);
    // }
    @GetMapping("/manager/appointmentList")
    public String getAllAppointment_M(Model model) {// capable of convert a string into object
        // model.addAttribute("appointmentList",
        // appointmentService.listAllAppointments());
        model.addAttribute("appointmentList", appointmentService.listAllAppointments());
        return "allAppointments";
    }

    // YYY PBI NO.2 - Manager view the appointment detail,
    // 这个view可以在customer和manager中通用
    @GetMapping("/appointmentList/view")
    public String getAppointment(Model model, @RequestParam("aid") int aid) {// capable of convert a string into object
        // model.addAttribute("appointmentList",
        // appointmentService.listAllAppointments());
        Appointment appointment = appointmentService.getAppointmentBy_Aid(aid);
        model.addAttribute("appointment", appointment);
        return "appointmentDetail";
    }
    // @PostMapping("/manager/appointmentList/view")
    // public String viewAppointment_M(@RequestParam("appointment") Appointment
    // appointment, Model model) {
    // Appointment appointmentDetail =
    // appointmentService.getAppointmentDetail_M(appointment);
    // model.addAttribute("appointmentDetail", appointmentDetail);

    // return "allAppointments";
    // }

    /*
     * Customer Part
     * This is a part to fullfill all the functions of customer.
     */

    // YYY PBI NO.3 - Customer can view all of history appointments (only
    // hisappointment)
    @GetMapping("/customer/appointmentList")
    public String getUserAppointment_C(Model model) {
        model.addAttribute("appointmentList", appointmentService.listAllAppointments());
        return "allAppointments";
    }

    @GetMapping("/manager/appointmentList/search")
    public String appointmentSearch(Model model) {
        model.addAttribute("keyword", new String());
        return "allAppointments";
    }

    @PostMapping("/manager/appointmentList/search")
    public String appointmentSearchBykey(Model model, @RequestParam("keyword") String keyword) {
        model.addAttribute("appointmentList", appointmentService.appointmentSearch(keyword));
        return "allAppointments";
    }

    // TODO : Number the PBI
    // ZYH PBI NO.i Customer can view appointments detail (only their own
    // appointment detail)
    // @GetMapping("/customer/appointmentList/view")
    // public Result<?> viewAppointment_C(@RequestParam User user) {
    // return appointmentService.getAppointmentDetail_C(user);
    // }

    // ZYH PBI NO.i Customer can search appointment by user name
    @GetMapping("/customer/appointmentList/search")
    public Result<?> getAppointmentByName_C(@RequestParam String username) {

        return appointmentService.getAppointmentListByUserName_C(username);
    }

    // bowenli's pbi

    @GetMapping("/appoint")
    public String makeappointment(HttpSession session, Model model) {

        String username = (String) session.getAttribute("user");
        User user = userRepo.findByUsername(username);

        List<Pet> petList = petService.listAllPets(user);
        List<Pet> petShown = new ArrayList<>();
        for (Pet pet: petList){
            if (pet.getSize().equals("") && pet.getType().equals("")){
            }
            else {
                petShown.add(pet);
            }
        }

        model.addAttribute("petList", petShown);
        model.addAttribute("number", petList.size());
        model.addAttribute("pet", new Pet());
        // 检查用户是否已登录
        if (username == null) {
            // 如果用户未登录，重定向到登录页面
            return "redirect:/appointment-system";
        }
        // save groomer list to the model
        model.addAttribute("appointmentForm", new AppointmentForm());
        List<Groomer> gList = groomerService.listAllGroomers();
        List<Groomer> sortedRankgroomers = new ArrayList<>(gList);
        Collections.sort(sortedRankgroomers, new Comparator<Groomer>() {
            @Override
            public int compare(Groomer g1, Groomer g2) {
                return g2.getRank() - g1.getRank();
            }
        });

        model.addAttribute("gList", gList);
        model.addAttribute("sortedRankgroomers", sortedRankgroomers);
        // save service list to the model
        List<ServiceType> serviceType = servicetypeRepo.findAll();
        model.addAttribute("serviceType", serviceType);
        return "makeappointment";

    }
    

    @PostMapping("/appoint")
    public String makeappointment_C(@ModelAttribute("appointmentForm") AppointmentForm appointmentForm,
            HttpSession session,
            RedirectAttributes redirectAttributes) {
        Appointment appointment = appointmentForm.toAppointment(Appointment.class);
        Result<?> result = appointmentService.makeAppointment_C(appointment);
        @SuppressWarnings("unchecked") java.util.Map<String,Object> saved = (java.util.Map<String,Object>)result.getData();
        session.setAttribute("price", ((Number)saved.get("totalPrice")).doubleValue());
        return "redirect:/Appointment/payment";
    }

    @GetMapping("/makeAppointment")
    public String makeAppointment(Model model) {
        return "makeAppointment";
    }

    @GetMapping("/payment")
    public String payment(HttpSession session, Model model) {
        Double price = (Double) session.getAttribute("price");
        model.addAttribute("price", price);
        return "payment";
    }

    // @PostMapping("/customer/makeappointment")
    // public Result<?> makeappointment_C(@RequestBody Appointment appointment) {
    // return appointmentService.makeAppointment_C(appointment);
    // }

    // Customer can cancel appointment
    @PostMapping("/customer/cancelAppointment")
    public Result<?> cancelAppointment_C(@RequestBody int aid) {
        return appointmentService.cancelAppointment_C(aid);
    }

    // Customer can modify appointment
    @PostMapping("/customer/editAppointment")
    public Result<?> editAppointment_C(@RequestBody Appointment appointment) {
        return appointmentService.modifyAppointment_C(appointment);
    }

}
