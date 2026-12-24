package com.cpt202.appointment_system.Controllers;

import com.cpt202.appointment_system.intercepter.AuthenticationInterceptor.ManagerOnly;
import java.sql.Timestamp;
import java.util.List;
import java.util.Map;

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
import org.springframework.web.bind.annotation.ResponseBody;
import com.cpt202.appointment_system.Common.ApiViews;
import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Models.Appointment;
import com.cpt202.appointment_system.Models.Pet;
import com.cpt202.appointment_system.Models.ServiceType;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Services.AppointmentService;
import com.cpt202.appointment_system.Services.GroomerService;
import com.cpt202.appointment_system.Services.PetService;
import com.cpt202.appointment_system.Services.SessionService;

import org.springframework.web.servlet.mvc.support.RedirectAttributes;
import com.cpt202.appointment_system.Models.AppointmentForm;
import com.cpt202.appointment_system.Repositories.ServiceTypeRepo;

@Controller
@RequestMapping("/Appointment")
public class AppointmentWebController {
    /*
     * Manager Part
     * This is a part to fullfill all the functions of managers.
     */

    // WJT Manger Part
    @Autowired
    private SessionService sessions;

    @Autowired
    private ServiceTypeRepo servicetypeRepo;

    @Autowired
    private AppointmentService appointmentService;

    @Autowired
    private GroomerService groomerService;

    @Autowired
    private PetService petService;

    @ManagerOnly
    @GetMapping("/manager/appointmentList/search/customername")
    @ResponseBody
    public List<Appointment> getAppointmentByName(@RequestParam String customerName) {
        return appointmentService.getAppointmentBy_CName(customerName);
    }

    @ManagerOnly
    @GetMapping("/manager/appointmentList/search/service")
    @ResponseBody
    public List<Appointment> getAppointmentByService(@RequestParam String service) {
        return appointmentService.getAppointmentBy_Service(service);
    }

    @ManagerOnly
    @GetMapping("/manager/appointmentList/search/grommer")
    @ResponseBody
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
    @ManagerOnly
    @GetMapping({"/manager/appointmentList", "/manager/appointmentList/search"})
    public String getAllAppointment_M(Model model) {// capable of convert a string into object
        // model.addAttribute("appointmentList",
        // appointmentService.listAllAppointments());
        model.addAttribute("appointmentList", appointmentService.listAllAppointments().stream().map(AppointmentView::new).toList());
        model.addAttribute("managerView", true);
        return "allAppointments";
    }

    // YYY PBI NO.2 - Manager view the appointment detail,
    // 这个view可以在customer和manager中通用
    @GetMapping("/appointmentList/view")
    public String getAppointment(Model model, @RequestParam("aid") int aid) {// capable of convert a string into object
        // model.addAttribute("appointmentList",
        // appointmentService.listAllAppointments());
        Appointment appointment = appointmentService.getAppointmentBy_Aid(aid);
        model.addAttribute("appointment", new AppointmentView(appointment));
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
        model.addAttribute("appointmentList", appointmentService.listAllAppointments().stream().map(AppointmentView::new).toList());
        return "allAppointments";
    }

    @ManagerOnly
    @PostMapping("/manager/appointmentList/search")
    public String appointmentSearchBykey(Model model, @RequestParam("keyword") String keyword) {
        model.addAttribute("appointmentList", appointmentService.appointmentSearch(keyword).stream().map(AppointmentView::new).toList());
        model.addAttribute("managerView", true);
        model.addAttribute("keyword", keyword);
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
    @ResponseBody
    public Result<?> getAppointmentByName_C(@RequestParam String username) {

        return appointmentService.getAppointmentListByUserName_C(username);
    }

    // bowenli's pbi

    @GetMapping({"/appoint", "/makeAppointment"})
    public String makeappointment(HttpSession session, Model model) {
        User user = sessions.customer(session);
        model.addAttribute("petList", petService.listAllPets(user));
        model.addAttribute("pet", new Pet());
        model.addAttribute("appointmentForm", new AppointmentForm());
        model.addAttribute("gList", groomerService.listAllGroomers());
        model.addAttribute("serviceType", servicetypeRepo.findAll().stream().map(ServiceOption::new).toList());
        return "makeappointment";
    }


    @PostMapping("/appoint")
    public String makeappointment_C(@ModelAttribute("appointmentForm") AppointmentForm appointmentForm,
            HttpSession session,
            RedirectAttributes redirectAttributes) {
        Appointment appointment = appointmentForm.toAppointment(Appointment.class);
        Result<?> result = appointmentService.makeAppointment_C(appointment);
        Map<?, ?> saved = (Map<?, ?>) result.getData();
        session.setAttribute("price", ((Number) saved.get("totalPrice")).doubleValue());
        return "redirect:/Appointment/payment";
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
    @ResponseBody
    public Result<?> cancelAppointment_C(@RequestBody int aid) {
        return appointmentService.cancelAppointment_C(aid);
    }

    // Customer can modify appointment
    @PostMapping("/customer/editAppointment")
    @ResponseBody
    public Result<?> editAppointment_C(@RequestBody Appointment appointment) {
        return appointmentService.modifyAppointment_C(appointment);
    }

    public record AppointmentView(Integer aid, String reference, Timestamp startTime, String customerName,
            String petName, String serviceName, String groomerName, String status, Double totalPrice) {
        private AppointmentView(Appointment appointment) {
            this(appointment.getAid(), ApiViews.appointmentReference(appointment), appointment.getStartTime(),
                    appointment.getUser().getName() == null ? appointment.getUser().getUsername() : appointment.getUser().getName(),
                    appointment.getPetName() == null ? appointment.getPet().getName() : appointment.getPetName(),
                    appointment.getServiceType().getServiceName(), appointment.getGroomer().getName(),
                    appointment.getStatus(), appointment.getTotalprice());
        }
    }

    public record ServiceOption(Integer sid, String serviceName, Integer serviceTime, Integer basicPrice) {
        private ServiceOption(ServiceType service) {
            this(service.getSid(), service.getServiceName(), service.getServiceTime(), service.getBasicPrice());
        }
    }

}
